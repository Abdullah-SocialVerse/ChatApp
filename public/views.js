// Hellohub — screens: sign in, feed, stories, explore, clips, profile, settings.
'use strict';

const ACCENTS = ['#ff4d8d', '#ff8a3d', '#ffc233', '#2ed3a0', '#27b8ff', '#7c5cff', '#e04dff'];
const view = () => $('#view');

// ================= SIGN IN / SIGN UP =================
function renderAuth(mode = 'login') {
  const signup = mode === 'signup';
  $('#app').innerHTML = `
  <main class="auth">
    <section class="auth-hero">
      <div class="logo big"><img src="/icon.svg" alt=""><span>Hellohub</span></div>
      <h1>Say hello to<br><em>everyone you care about.</em></h1>
      <p>Share photos, videos and stories. Chat one-to-one, in groups, or broadcast on your own channel.</p>
      <ul class="hero-chips">
        <li>${icon('image')} Feed</li><li>${icon('camera')} Stories</li><li>${icon('clips')} Clips</li>
        <li>${icon('chat')} Chats</li><li>${icon('users')} Groups</li><li>${icon('megaphone')} Channels</li>
      </ul>
    </section>
    <section class="auth-card">
      <h2>${signup ? 'Create your account' : 'Welcome back'}</h2>
      <p class="muted">${signup ? 'It takes less than a minute.' : 'Log in to pick up where you left off.'}</p>
      <form data-form="${signup ? 'signup' : 'login'}" novalidate>
        ${signup ? `<label>Your name<input name="displayName" maxlength="40" autocomplete="name" placeholder="Abdullah"></label>` : ''}
        <label>Username<input name="username" required maxlength="${signup ? 20 : 120}" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="${signup ? 'letters, numbers, . or _' : 'username or email'}" autofocus></label>
        ${signup ? `<label>Email <span class="muted">(optional)</span><input name="email" type="email" maxlength="120" autocomplete="email" placeholder="you@example.com"></label>` : ''}
        <label>Password<input name="password" type="password" required autocomplete="${signup ? 'new-password' : 'current-password'}" placeholder="${signup ? 'at least 8 characters' : 'your password'}"></label>
        <p class="form-error" hidden></p>
        <button class="btn primary wide" type="submit">${signup ? 'Create account' : 'Log in'}</button>
      </form>
      <p class="switch">${signup ? 'Already have an account?' : 'New to Hellohub?'}
        <button class="link" data-act="auth-mode" data-mode="${signup ? 'login' : 'signup'}">${signup ? 'Log in' : 'Create an account'}</button></p>
    </section>
  </main>`;
}
actions['auth-mode'] = (el) => renderAuth(el.dataset.mode);

async function submitAuth(form, path) {
  const data = Object.fromEntries(new FormData(form));
  const err = $('.form-error', form);
  const btn = $('button[type=submit]', form);
  err.hidden = true;
  btn.disabled = true;
  try {
    const res = await api('POST', path, data);
    state.token = res.token;
    localStorage.setItem('hh_token', res.token);
    state.me = res.user;
    location.hash = '#/home';
    startApp();
  } catch (e) {
    err.textContent = e.message;
    err.hidden = false;
    btn.disabled = false;
  }
}
forms.login = (f) => submitAuth(f, '/auth/login');
forms.signup = (f) => submitAuth(f, '/auth/register');

function logout() {
  localStorage.removeItem('hh_token');
  state.token = null;
  state.me = null;
  state.chats = [];
  if (state.socket) state.socket.disconnect();
  state.socket = null;
  closeAllModals();
  location.hash = '';
  renderAuth();
}
actions.logout = async () => {
  if (await confirmBox('Log out?', 'You will need your password to get back in.', 'Log out', false)) logout();
};

// ================= APP SHELL =================
const NAV = [
  ['home', 'Home', 'home'],
  ['explore', 'Explore', 'compass'],
  ['clips', 'Clips', 'clips'],
  ['chats', 'Messages', 'chat'],
  ['notifications', 'Activity', 'bell'],
  ['saved', 'Saved', 'bookmark']
];

function renderShell() {
  $('#app').innerHTML = `
  <div class="shell">
    <nav class="side">
      <a class="logo" href="#/home"><img src="/icon.svg" alt=""><span>Hellohub</span></a>
      <div class="nav-links">
        ${NAV.map(([r, label, ic]) => `<a href="#/${r}" data-nav="${r}">${icon(ic)}<span>${label}</span><b class="badge" data-badge="${r}" hidden></b></a>`).join('')}
        <a href="#/u/${esc(state.me.username)}" data-nav="me"><span class="nav-av">${avatar(state.me, 26)}</span><span>Profile</span></a>
      </div>
      <button class="btn primary create" data-act="compose">${icon('plus')}<span>Create</span></button>
      <a class="side-foot" href="#/settings" data-nav="settings">${icon('settings')}<span>Settings</span></a>
    </nav>
    <header class="topbar">
      <a class="logo" href="#/home"><img src="/icon.svg" alt=""><span>Hellohub</span></a>
      <div>
        <a class="icon-btn" href="#/notifications" aria-label="Activity">${icon('bell')}<b class="badge" data-badge="notifications" hidden></b></a>
        <a class="icon-btn" href="#/settings" aria-label="Settings">${icon('settings')}</a>
      </div>
    </header>
    <main id="view"></main>
    <nav class="tabbar">
      <a href="#/home" data-nav="home" aria-label="Home">${icon('home')}</a>
      <a href="#/explore" data-nav="explore" aria-label="Explore">${icon('compass')}</a>
      <button data-act="compose" class="tab-create" aria-label="Create">${icon('plus')}</button>
      <a href="#/chats" data-nav="chats" aria-label="Messages">${icon('chat')}<b class="badge" data-badge="chats" hidden></b></a>
      <a href="#/u/${esc(state.me.username)}" data-nav="me" aria-label="Profile">${avatar(state.me, 26)}</a>
    </nav>
  </div>`;
}

function setBadge(name, n) {
  $$(`[data-badge="${name}"]`).forEach((b) => {
    b.hidden = !n;
    b.textContent = n > 99 ? '99+' : n;
  });
}
function refreshBadges() {
  setBadge('notifications', state.notifCount);
  setBadge('chats', state.chats.reduce((sum, c) => sum + (c.unread || 0), 0));
}

// ================= POSTS =================
function mediaHtml(p, cls = '') {
  if (!p.media) return '';
  return p.mediaType === 'video'
    ? `<div class="post-media ${cls}"><video src="${esc(p.media)}" controls playsinline preload="metadata"></video></div>`
    : `<div class="post-media ${cls}" data-act="dbl-like" data-id="${p.id}"><img src="${esc(p.media)}" alt="" loading="lazy"></div>`;
}

function postCard(p, { detail = false } = {}) {
  return `
  <article class="card post" data-post="${p.id}">
    <header class="post-head">
      <a href="#/u/${esc(p.author.username)}">${avatar(p.author, 42)}</a>
      <div class="grow">
        <a class="name" href="#/u/${esc(p.author.username)}">${esc(p.author.displayName)}</a>
        <div class="muted small">@${esc(p.author.username)} · ${timeAgo(p.createdAt)}</div>
      </div>
      <button class="icon-btn" data-act="post-menu" data-id="${p.id}" data-mine="${p.mine}" aria-label="Post options">${icon('more')}</button>
    </header>
    ${p.caption ? `<p class="post-text ${p.media ? '' : 'big'}">${rich(p.caption)}</p>` : ''}
    ${mediaHtml(p)}
    <footer class="post-actions">
      <button class="act ${p.liked ? 'on' : ''}" data-act="like" data-id="${p.id}" aria-label="Like">${icon('heart')}<span data-like-count>${p.likeCount ? count(p.likeCount) : ''}</span></button>
      ${detail
        ? `<button class="act" data-act="focus-comment" aria-label="Comment">${icon('comment')}<span data-comment-count>${p.commentCount ? count(p.commentCount) : ''}</span></button>`
        : `<a class="act" href="#/post/${p.id}" aria-label="Comments">${icon('comment')}<span>${p.commentCount ? count(p.commentCount) : ''}</span></a>`}
      <button class="act" data-act="share-post" data-id="${p.id}" aria-label="Send in a message">${icon('send')}</button>
      <span class="grow"></span>
      <button class="act save ${p.saved ? 'on' : ''}" data-act="save" data-id="${p.id}" aria-label="Save">${icon('bookmark')}</button>
    </footer>
    ${p.likeCount ? `<button class="link small likes-line" data-act="show-likes" data-id="${p.id}">${plural(p.likeCount, 'like')}</button>` : ''}
  </article>`;
}

// Square tile used in grids (explore, profile, saved, hashtags).
function tile(p) {
  const inner = p.media
    ? p.mediaType === 'video'
      ? `<video src="${esc(p.media)}#t=0.1" preload="metadata" muted playsinline></video><i class="tile-kind">${icon('clips')}</i>`
      : `<img src="${esc(p.media)}" alt="" loading="lazy">`
    : `<span class="tile-text">${esc(p.caption.slice(0, 140))}</span>`;
  return `<a class="tile" href="#/post/${p.id}">${inner}<span class="tile-meta">${icon('heart')} ${count(p.likeCount)} &nbsp; ${icon('comment')} ${count(p.commentCount)}</span></a>`;
}
const grid = (posts) => `<div class="grid">${posts.map(tile).join('')}</div>`;

actions.like = async (el) => {
  const res = await busy(el, () => api('POST', `/posts/${el.dataset.id}/like`));
  if (!res) return;
  $$(`[data-act="like"][data-id="${el.dataset.id}"]`).forEach((b) => {
    b.classList.toggle('on', res.liked);
    const c = $('[data-like-count]', b);
    if (c) c.textContent = res.likeCount ? count(res.likeCount) : '';
    if (res.liked) {
      b.classList.remove('pop');
      void b.offsetWidth;
      b.classList.add('pop');
    }
  });
};
// Double-tap a photo to like it.
let lastTap = { id: null, at: 0 };
actions['dbl-like'] = (el) => {
  const t = Date.now();
  if (lastTap.id === el.dataset.id && t - lastTap.at < 350) {
    const btn = $(`[data-act="like"][data-id="${el.dataset.id}"]`);
    if (btn && !btn.classList.contains('on')) actions.like(btn);
    el.classList.remove('burst');
    void el.offsetWidth;
    el.classList.add('burst');
  }
  lastTap = { id: el.dataset.id, at: t };
};
actions.save = async (el) => {
  const res = await busy(el, () => api('POST', `/posts/${el.dataset.id}/save`));
  if (!res) return;
  el.classList.toggle('on', res.saved);
  toast(res.saved ? 'Saved' : 'Removed from saved');
};
actions['post-menu'] = (el) => {
  const id = el.dataset.id;
  openMenu(el, [
    { icon: 'copy', label: 'Copy link', run: () => copyText(`${location.origin}/#/post/${id}`) },
    { icon: 'send', label: 'Send in a message', run: () => sharePost(id) },
    el.dataset.mine === 'true' && {
      icon: 'trash', label: 'Delete post', danger: true,
      run: async () => {
        if (!(await confirmBox('Delete this post?', 'This cannot be undone.', 'Delete'))) return;
        if (!(await attempt(() => api('DELETE', `/posts/${id}`)))) return;
        toast('Post deleted');
        if (location.hash.startsWith('#/post/')) history.back();
        else $$(`[data-post="${id}"]`).forEach((n) => n.remove());
      }
    }
  ]);
};
async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied');
  } catch (e) {
    toast('Could not copy', 'bad');
  }
}
actions['show-likes'] = async (el) => {
  const users = await attempt(() => api('GET', `/posts/${el.dataset.id}/likes`));
  if (users) userListModal('Likes', users);
};
actions['share-post'] = (el) => sharePost(el.dataset.id);

function userRow(u, right = '') {
  return `<div class="user-row"><a href="#/u/${esc(u.username)}" data-act="close-modal">${avatar(u, 44)}</a>
    <a class="grow" href="#/u/${esc(u.username)}" data-act="close-modal"><div class="name">${esc(u.displayName)}</div><div class="muted small">@${esc(u.username)}</div></a>${right}</div>`;
}
const followBtn = (u) =>
  u.isMe || u.following === undefined ? '' :
  `<button class="btn sm ${u.following ? 'ghost' : 'primary'}" data-act="follow" data-id="${u.id}" data-on="${u.following}">${u.following ? 'Following' : 'Follow'}</button>`;

function userListModal(title, users) {
  openModal(`${modalHead(title)}<div class="modal-body list">${
    users.length ? users.map((u) => userRow(u, followBtn(u))).join('') : '<p class="muted center pad">Nobody here yet.</p>'}</div>`);
}

actions.follow = async (el) => {
  const on = el.dataset.on === 'true';
  const res = await busy(el, () => api(on ? 'DELETE' : 'POST', `/users/${el.dataset.id}/follow`));
  if (!res) return;
  $$(`[data-act="follow"][data-id="${el.dataset.id}"]`).forEach((b) => {
    b.dataset.on = res.following;
    b.textContent = res.following ? 'Following' : 'Follow';
    b.classList.toggle('primary', !res.following);
    b.classList.toggle('ghost', res.following);
  });
  const fc = $('[data-followers]');
  if (fc && fc.dataset.followers === el.dataset.id) {
    const n = Number(fc.dataset.n) + (res.following ? 1 : -1);
    fc.dataset.n = n;
    fc.querySelector('b').textContent = count(n);
  }
};

// ================= HOME =================
let feedCursor = null;
async function viewHome() {
  view().innerHTML = `
  <div class="cols">
    <div class="col-main">
      <div class="stories" id="stories">${spinner}</div>
      <button class="card composer-teaser" data-act="compose">${avatar(state.me, 40)}<span>What's happening, ${esc(state.me.displayName.split(' ')[0])}?</span>${icon('image')}</button>
      <div id="feed">${spinner}</div>
    </div>
    <aside class="col-side" id="rail"></aside>
  </div>`;
  loadStories();
  loadRail();
  feedCursor = null;
  const posts = await attempt(() => api('GET', '/posts/feed'));
  const feed = $('#feed');
  if (!posts || !feed) return;
  if (!posts.length) {
    feed.innerHTML = emptyState('compass', 'Your feed is ready for you', 'Follow a few people or share your first post to fill it up.',
      `<div class="row-center"><a class="btn primary" href="#/explore">Find people</a><button class="btn ghost" data-act="compose">Create a post</button></div>`);
    return;
  }
  feed.innerHTML = posts.map((p) => postCard(p)).join('') + moreButton(posts, 12, 'more-feed');
  feedCursor = posts[posts.length - 1].createdAt;
}
const moreButton = (rows, pageSize, act) =>
  rows.length >= pageSize ? `<button class="btn ghost wide more" data-act="${act}">Show more</button>` : '';
actions['more-feed'] = async (el) => {
  const posts = await busy(el, () => api('GET', `/posts/feed?before=${feedCursor}`));
  if (!posts) return;
  el.insertAdjacentHTML('beforebegin', posts.map((p) => postCard(p)).join(''));
  if (posts.length) feedCursor = posts[posts.length - 1].createdAt;
  if (posts.length < 12) el.remove();
};

async function loadRail() {
  const rail = $('#rail');
  if (!rail) return;
  const [people, tags] = await Promise.all([
    api('GET', '/users/suggested').catch(() => []),
    api('GET', '/tags/trending').catch(() => [])
  ]);
  if (!$('#rail')) return;
  rail.innerHTML = `
    <section class="card rail-card"><h3>People to follow</h3>
      ${people.length ? people.slice(0, 5).map((u) => userRow(u, followBtn(u))).join('') : '<p class="muted small">You are following everyone here. Invite your friends!</p>'}
    </section>
    <section class="card rail-card"><h3>Trending this week</h3>
      ${tags.length ? tags.map((t) => `<a class="tag-row" href="#/tag/${encodeURIComponent(t.tag)}"><b>#${esc(t.tag)}</b><span class="muted small">${plural(t.count, 'post')}</span></a>`).join('')
        : '<p class="muted small">Add a #hashtag to a post to start a trend.</p>'}
    </section>
    <p class="muted small foot">Hellohub · made by Abdullah</p>`;
}

// ================= STORIES =================
let storyGroups = [];
async function loadStories() {
  const groups = await api('GET', '/stories').catch(() => []);
  const box = $('#stories');
  if (!box) return;
  storyGroups = groups;
  const mine = groups.find((g) => g.isMe);
  box.innerHTML = `
    <button class="story" data-act="${mine ? 'open-story' : 'compose-story'}" data-i="${mine ? groups.indexOf(mine) : ''}">
      <span class="ring ${mine ? '' : 'none'}">${avatar(state.me, 62)}${mine ? '' : `<i class="story-add">${icon('plus')}</i>`}</span>
      <span>Your story</span>
    </button>
    ${groups.map((g, i) => g.isMe ? '' : `
    <button class="story" data-act="open-story" data-i="${i}">
      <span class="ring ${g.allSeen ? 'seen' : ''}">${avatar(g.user, 62)}</span><span>${esc(g.user.displayName.split(' ')[0])}</span>
    </button>`).join('')}`;
}

let storyTimer = null;
function openStory(gi, ii = 0) {
  clearTimeout(storyTimer);
  const g = storyGroups[gi];
  if (!g) return closeStory();
  if (ii < 0) return gi > 0 ? openStory(gi - 1, storyGroups[gi - 1].items.length - 1) : openStory(gi, 0);
  if (ii >= g.items.length) return gi + 1 < storyGroups.length ? openStory(gi + 1, 0) : closeStory();
  const it = g.items[ii];
  let wrap = $('.story-view');
  if (!wrap) {
    wrap = openModal('', { cls: 'story-view', onClose: () => { clearTimeout(storyTimer); if ($('#stories')) loadStories(); } }).firstElementChild;
  }
  wrap.innerHTML = `
    <div class="story-bars">${g.items.map((_, k) => `<i class="${k < ii ? 'done' : k === ii ? 'now' : ''}"><b></b></i>`).join('')}</div>
    <header class="story-top">${avatar(g.user, 36)}<div class="grow"><b>${esc(g.user.displayName)}</b> <span class="small">${timeAgo(it.createdAt)}</span></div>
      ${g.isMe ? `<button class="icon-btn" data-act="story-viewers" data-id="${it.id}" aria-label="Viewers">${icon('eye')}<span class="small">${it.views || 0}</span></button>
      <button class="icon-btn" data-act="story-delete" data-id="${it.id}" aria-label="Delete story">${icon('trash')}</button>
      <button class="icon-btn" data-act="compose-story" aria-label="Add to story">${icon('plus')}</button>` : ''}
      <button class="icon-btn" data-act="close-modal" aria-label="Close">${icon('x')}</button></header>
    <div class="story-media">${it.mediaType === 'video'
      ? `<video src="${esc(it.media)}" autoplay playsinline></video>` : `<img src="${esc(it.media)}" alt="">`}</div>
    ${it.caption ? `<p class="story-cap">${esc(it.caption)}</p>` : ''}
    <button class="story-nav prev" data-act="story-step" data-g="${gi}" data-i="${ii - 1}" aria-label="Previous"></button>
    <button class="story-nav next" data-act="story-step" data-g="${gi}" data-i="${ii + 1}" aria-label="Next"></button>`;
  const next = () => openStory(gi, ii + 1);
  const bar = $('.story-bars .now b', wrap);
  const run = (ms) => {
    bar.style.transitionDuration = ms + 'ms';
    requestAnimationFrame(() => requestAnimationFrame(() => (bar.style.width = '100%')));
    storyTimer = setTimeout(next, ms);
  };
  const video = $('video', wrap);
  if (video) {
    video.onloadedmetadata = () => run(Math.min(Math.max(video.duration || 5, 2), 60) * 1000);
    video.onerror = () => run(4000);
  } else run(5000);
  if (!it.seen) {
    it.seen = true;
    api('POST', `/stories/${it.id}/view`).catch(() => {});
  }
}
function closeStory() {
  clearTimeout(storyTimer);
  const w = $('.story-view');
  if (w) closeModal(w);
}
actions['open-story'] = (el) => openStory(Number(el.dataset.i), 0);
actions['story-step'] = (el) => openStory(Number(el.dataset.g), Number(el.dataset.i));
actions['story-viewers'] = async (el) => {
  clearTimeout(storyTimer);
  const users = await attempt(() => api('GET', `/stories/${el.dataset.id}/viewers`));
  if (users) userListModal('Seen by', users);
};
actions['story-delete'] = async (el) => {
  clearTimeout(storyTimer);
  if (!(await confirmBox('Delete this story?', 'It will disappear for everyone.', 'Delete'))) return;
  if (!(await attempt(() => api('DELETE', `/stories/${el.dataset.id}`)))) return;
  closeStory();
  toast('Story deleted');
};

// ================= CREATE (post or story) =================
let composeFile = null;
function openCompose(kind = 'post') {
  closeStory();
  composeFile = null;
  openModal(`
    ${modalHead('Create')}
    <div class="tabs" role="tablist">
      <button class="${kind === 'post' ? 'on' : ''}" data-act="compose-kind" data-kind="post">Post</button>
      <button class="${kind === 'story' ? 'on' : ''}" data-act="compose-kind" data-kind="story">Story</button>
    </div>
    <form class="modal-body compose" data-form="compose" data-kind="${kind}">
      <textarea name="caption" maxlength="${kind === 'post' ? 2000 : 200}" rows="${kind === 'post' ? 4 : 2}" placeholder="${kind === 'post' ? 'Share something… add #hashtags to get discovered' : 'Add a caption (optional)'}" ${kind === 'post' ? 'autofocus' : ''}></textarea>
      <div class="preview" hidden></div>
      <label class="drop">${icon('image')}<span>${kind === 'post' ? 'Add a photo or video' : 'Choose a photo or video'}</span>
        <input type="file" accept="image/jpeg,image/png,image/gif,image/webp,video/mp4,video/webm,video/quicktime" data-input="compose-file" hidden></label>
      <p class="muted small">${kind === 'post' ? 'Videos you post also appear in Clips.' : 'Stories disappear after 24 hours.'}</p>
      <button class="btn primary wide" type="submit">${kind === 'post' ? 'Post' : 'Share story'}</button>
    </form>`, { cls: 'compose-modal' });
}
actions.compose = () => openCompose('post');
actions['compose-story'] = () => openCompose('story');
actions['compose-kind'] = (el) => {
  closeModal(el);
  openCompose(el.dataset.kind);
};
inputs['compose-file'] = (el) => {
  const file = el.files[0];
  const info = checkFile(file);
  const box = $('.preview', el.closest('form'));
  if (!info) {
    el.value = '';
    return;
  }
  composeFile = file;
  box.hidden = false;
  box.innerHTML = (info.type === 'video' ? `<video src="${info.url}" controls muted playsinline></video>` : `<img src="${info.url}" alt="">`) +
    `<button type="button" class="icon-btn remove" data-act="compose-clear" aria-label="Remove">${icon('x')}</button>`;
};
actions['compose-clear'] = (el) => {
  composeFile = null;
  const form = el.closest('form');
  $('input[type=file]', form).value = '';
  const box = $('.preview', form);
  box.hidden = true;
  box.innerHTML = '';
};
forms.compose = async (form) => {
  const kind = form.dataset.kind;
  const caption = form.caption.value.trim();
  if (kind === 'story' && !composeFile) return toast('Choose a photo or video for your story', 'bad');
  if (kind === 'post' && !caption && !composeFile) return toast('Write something or add a photo or video', 'bad');
  const fd = new FormData();
  fd.append('caption', caption);
  if (composeFile) fd.append('media', composeFile);
  const btn = $('button[type=submit]', form);
  btn.textContent = 'Uploading…';
  const res = await busy(btn, () => api('POST', kind === 'post' ? '/posts' : '/stories', fd));
  if (!res) return (btn.textContent = kind === 'post' ? 'Post' : 'Share story');
  closeModal(form);
  toast(kind === 'post' ? 'Posted' : 'Story shared', 'good');
  if (location.hash === '#/home' || location.hash === '') viewHome();
  else location.hash = '#/home';
};

// ================= EXPLORE =================
async function viewExplore() {
  view().innerHTML = `
  <div class="page">
    <div class="search-box">${icon('search')}<input type="search" placeholder="Search people by name or @username" data-input="explore-search" autocomplete="off"></div>
    <div id="explore-body">${spinner}</div>
  </div>`;
  exploreHome();
}
async function exploreHome() {
  const [people, tags, posts] = await Promise.all([
    api('GET', '/users/suggested').catch(() => []),
    api('GET', '/tags/trending').catch(() => []),
    api('GET', '/posts/explore').catch(() => [])
  ]);
  const body = $('#explore-body');
  if (!body) return;
  body.innerHTML = `
    ${tags.length ? `<div class="chips">${tags.map((t) => `<a class="chip" href="#/tag/${encodeURIComponent(t.tag)}">#${esc(t.tag)}</a>`).join('')}</div>` : ''}
    ${people.length ? `<h3 class="section">People to follow</h3><div class="people">${people.map((u) => `
      <div class="card person"><a href="#/u/${esc(u.username)}">${avatar(u, 64)}</a><a class="name" href="#/u/${esc(u.username)}">${esc(u.displayName)}</a>
      <span class="muted small">@${esc(u.username)}</span>${followBtn(u)}</div>`).join('')}</div>` : ''}
    <h3 class="section">Latest photos and videos</h3>
    ${posts.length ? grid(posts) : emptyState('image', 'Nothing to explore yet', 'Be the first to share a photo or video.', '<button class="btn primary" data-act="compose">Create a post</button>')}`;
}
inputs['explore-search'] = debounce(async (el) => {
  const term = el.value.trim();
  const body = $('#explore-body');
  if (!body) return;
  if (!term) return exploreHome();
  const users = await api('GET', `/users/search?q=${encodeURIComponent(term)}`).catch(() => []);
  if (el.value.trim() !== term || !$('#explore-body')) return;
  body.innerHTML = users.length
    ? `<div class="card list">${users.map((u) => userRow(u, followBtn(u))).join('')}</div>`
    : emptyState('search', 'No one found', `No account matches “${term}”.`);
});

// ================= CLIPS =================
let clipObserver = null;
let clipsMuted = true;
async function viewClips() {
  view().innerHTML = `<div class="clips" id="clips">${spinner}</div>`;
  const clips = await attempt(() => api('GET', '/posts/clips'));
  const box = $('#clips');
  if (!clips || !box) return;
  if (!clips.length) {
    box.innerHTML = emptyState('clips', 'No clips yet', 'Post a video and it will show up here for everyone.', '<button class="btn primary" data-act="compose">Post a video</button>');
    return;
  }
  box.innerHTML = clips.map((p) => `
    <section class="clip" data-post="${p.id}">
      <video src="${esc(p.media)}" loop playsinline muted preload="metadata" data-act="clip-toggle"></video>
      <div class="clip-info">
        <a class="clip-author" href="#/u/${esc(p.author.username)}">${avatar(p.author, 38)}<b>${esc(p.author.displayName)}</b></a>
        ${p.caption ? `<p>${rich(p.caption)}</p>` : ''}
      </div>
      <div class="clip-actions">
        <button class="act ${p.liked ? 'on' : ''}" data-act="like" data-id="${p.id}" aria-label="Like">${icon('heart')}<span data-like-count>${p.likeCount ? count(p.likeCount) : ''}</span></button>
        <a class="act" href="#/post/${p.id}" aria-label="Comments">${icon('comment')}<span>${p.commentCount ? count(p.commentCount) : ''}</span></a>
        <button class="act" data-act="share-post" data-id="${p.id}" aria-label="Send">${icon('send')}</button>
        <button class="act save ${p.saved ? 'on' : ''}" data-act="save" data-id="${p.id}" aria-label="Save">${icon('bookmark')}</button>
        <button class="act" data-act="clip-mute" aria-label="Sound">${icon(clipsMuted ? 'mute' : 'volume')}</button>
      </div>
    </section>`).join('');
  if (clipObserver) clipObserver.disconnect();
  clipObserver = new IntersectionObserver((entries) => {
    entries.forEach((en) => {
      const v = $('video', en.target);
      if (en.isIntersecting) {
        v.muted = clipsMuted;
        v.play().catch(() => {});
      } else v.pause();
    });
  }, { threshold: 0.6 });
  $$('.clip', box).forEach((c) => clipObserver.observe(c));
}
actions['clip-toggle'] = (el) => (el.paused ? el.play().catch(() => {}) : el.pause());
actions['clip-mute'] = () => {
  clipsMuted = !clipsMuted;
  $$('.clip video').forEach((v) => (v.muted = clipsMuted));
  $$('[data-act="clip-mute"]').forEach((b) => (b.innerHTML = icon(clipsMuted ? 'mute' : 'volume')));
};

// ================= POST PAGE (with comments) =================
async function viewPost(id) {
  view().innerHTML = `<div class="page narrow">${spinner}</div>`;
  const [post, comments] = await Promise.all([
    api('GET', `/posts/${id}`).catch(() => null),
    api('GET', `/posts/${id}/comments`).catch(() => [])
  ]);
  const page = $('.page', view());
  if (!page) return;
  if (!post) {
    page.innerHTML = emptyState('image', 'Post not found', 'It may have been deleted.', '<a class="btn primary" href="#/home">Back to home</a>');
    return;
  }
  page.innerHTML = `
    <button class="btn ghost sm back" data-act="go-back">${icon('back')} Back</button>
    ${postCard(post, { detail: true })}
    <section class="card comments">
      <h3>Comments</h3>
      <div id="comment-list">${comments.length ? comments.map(commentHtml).join('') : '<p class="muted small" data-none>No comments yet. Start the conversation.</p>'}</div>
      <form class="comment-form" data-form="comment" data-id="${post.id}">
        ${avatar(state.me, 36)}<input name="text" maxlength="500" placeholder="Add a comment…" autocomplete="off" required>
        <button class="btn primary sm" type="submit">Post</button>
      </form>
    </section>`;
}
const commentHtml = (c) => `
  <div class="comment" data-comment="${c.id}"><a href="#/u/${esc(c.author.username)}">${avatar(c.author, 34)}</a>
    <div class="grow"><a class="name" href="#/u/${esc(c.author.username)}">${esc(c.author.displayName)}</a> <span class="muted small">${timeAgo(c.createdAt)}</span>
      <p>${rich(c.text)}</p></div>
    ${c.canDelete ? `<button class="icon-btn" data-act="comment-delete" data-id="${c.id}" aria-label="Delete comment">${icon('trash')}</button>` : ''}</div>`;
actions['go-back'] = () => (history.length > 1 ? history.back() : (location.hash = '#/home'));
actions['focus-comment'] = () => {
  const i = $('.comment-form input');
  if (i) i.focus();
};
function bumpComments(delta) {
  const c = $('[data-comment-count]');
  if (!c) return;
  const n = Math.max(0, (Number(c.dataset.n || c.textContent) || 0) + delta);
  c.dataset.n = n;
  c.textContent = n ? count(n) : '';
}
forms.comment = async (form) => {
  const text = form.text.value.trim();
  if (!text) return;
  const c = await busy($('button', form), () => api('POST', `/posts/${form.dataset.id}/comments`, { text }));
  if (!c) return;
  form.reset();
  const list = $('#comment-list');
  const none = $('[data-none]', list);
  if (none) none.remove();
  list.insertAdjacentHTML('beforeend', commentHtml(c));
  bumpComments(1);
};
actions['comment-delete'] = async (el) => {
  if (!(await confirmBox('Delete this comment?', '', 'Delete'))) return;
  if (!(await attempt(() => api('DELETE', `/comments/${el.dataset.id}`)))) return;
  el.closest('.comment').remove();
  bumpComments(-1);
};

// ================= PROFILE =================
async function viewProfile(username) {
  view().innerHTML = `<div class="page">${spinner}</div>`;
  const u = await api('GET', `/users/${encodeURIComponent(username)}`).catch(() => null);
  const page = $('.page', view());
  if (!page) return;
  if (!u) {
    page.innerHTML = emptyState('user', 'Account not found', `There is no @${username} on Hellohub.`, '<a class="btn primary" href="#/explore">Find people</a>');
    return;
  }
  page.innerHTML = `
    <section class="profile">
      <div class="profile-cover" style="--c:${esc(u.accent)}"></div>
      <div class="profile-main">
        ${avatar(u, 112, 'profile-av')}
        <div class="profile-actions">
          ${u.isMe ? `<a class="btn ghost" href="#/settings">${icon('edit')} Edit profile</a>`
            : u.isSystem ? '' : `${followBtn(u).replace('btn sm', 'btn')}<button class="btn ghost" data-act="dm" data-id="${u.id}">${icon('chat')} Message</button>`}
        </div>
        <h1>${esc(u.displayName)}</h1>
        <p class="muted">@${esc(u.username)}${u.followsMe ? ' <span class="pill">Follows you</span>' : ''}</p>
        ${u.bio ? `<p class="bio">${rich(u.bio)}</p>` : u.isMe ? `<p class="bio muted">Add a bio in <a href="#/settings">Settings</a> so people know who you are.</p>` : ''}
        <div class="stats">
          <span><b>${count(u.postCount)}</b> posts</span>
          <button class="link" data-act="user-list" data-kind="followers" data-id="${u.id}" data-followers="${u.id}" data-n="${u.followers}"><b>${count(u.followers)}</b> followers</button>
          <button class="link" data-act="user-list" data-kind="following" data-id="${u.id}"><b>${count(u.followingCount)}</b> following</button>
        </div>
      </div>
    </section>
    <div id="profile-posts">${spinner}</div>`;
  const posts = await api('GET', `/posts/by/${u.id}`).catch(() => []);
  const box = $('#profile-posts');
  if (!box) return;
  box.innerHTML = posts.length ? grid(posts)
    : emptyState('image', u.isMe ? 'Share your first post' : 'No posts yet', u.isMe ? 'Photos, videos and thoughts you post will appear here.' : `${u.displayName} has not posted anything yet.`,
        u.isMe ? '<button class="btn primary" data-act="compose">Create a post</button>' : '');
}
actions['user-list'] = async (el) => {
  const users = await attempt(() => api('GET', `/users/${el.dataset.id}/${el.dataset.kind}`));
  if (users) userListModal(el.dataset.kind === 'followers' ? 'Followers' : 'Following', users);
};

// ================= SAVED / HASHTAG / ACTIVITY =================
async function viewSaved() {
  view().innerHTML = `<div class="page"><h1 class="title">Saved</h1><div id="saved">${spinner}</div></div>`;
  const posts = await attempt(() => api('GET', '/posts/saved'));
  const box = $('#saved');
  if (!posts || !box) return;
  box.innerHTML = posts.length ? grid(posts) : emptyState('bookmark', 'Nothing saved yet', 'Tap the bookmark on any post to keep it here. Only you can see this.');
}
async function viewTag(tag) {
  tag = decodeURIComponent(tag);
  view().innerHTML = `<div class="page"><h1 class="title">#${esc(tag)}</h1><div id="tagged">${spinner}</div></div>`;
  const posts = await attempt(() => api('GET', `/posts/tag/${encodeURIComponent(tag)}`));
  const box = $('#tagged');
  if (!posts || !box) return;
  box.innerHTML = posts.length ? `<p class="muted">${plural(posts.length, 'post')}</p>${grid(posts)}`
    : emptyState('hash', 'No posts with this hashtag', `Be the first to post with #${tag}.`, '<button class="btn primary" data-act="compose">Create a post</button>');
}

const NOTIF_TEXT = { like: 'liked your post', comment: 'commented on your post', follow: 'started following you', added: 'added you to' };
async function viewNotifications() {
  view().innerHTML = `<div class="page narrow"><h1 class="title">Activity</h1><div id="notifs">${spinner}</div></div>`;
  const items = await attempt(() => api('GET', '/notifications'));
  const box = $('#notifs');
  if (!items || !box) return;
  box.innerHTML = items.length ? `<div class="card list">${items.map((n) => {
    const href = n.postId ? `#/post/${n.postId}` : n.chatId ? `#/chats/${n.chatId}` : `#/u/${esc(n.actor.username)}`;
    return `<a class="notif ${n.read ? '' : 'unread'}" href="${href}">${avatar(n.actor, 44)}
      <div class="grow"><b>${esc(n.actor.displayName)}</b> ${NOTIF_TEXT[n.type] || ''}${n.type === 'added' ? ` <b>${esc(n.preview)}</b>` : ''}
        ${n.type === 'comment' ? `<div class="muted clamp">“${esc(n.preview)}”</div>` : ''}<div class="muted small">${timeAgo(n.createdAt)}</div></div>
      ${n.postThumb ? `<img class="thumb" src="${esc(n.postThumb)}" alt="">` : ''}</a>`;
  }).join('')}</div>` : emptyState('bell', 'No activity yet', 'Likes, comments and new followers will show up here.');
  if (state.notifCount) {
    state.notifCount = 0;
    refreshBadges();
    api('POST', '/notifications/read').catch(() => {});
  }
}

// ================= SETTINGS =================
function viewSettings() {
  const me = state.me;
  const dark = document.documentElement.dataset.theme !== 'light';
  view().innerHTML = `
  <div class="page narrow">
    <h1 class="title">Settings</h1>
    <section class="card set">
      <h3>Profile</h3>
      <div class="set-avatar">${avatar(me, 84)}
        <div><label class="btn ghost sm">${icon('camera')} Change photo<input type="file" accept="image/jpeg,image/png,image/gif,image/webp" data-input="avatar-file" hidden></label>
        ${me.avatar ? `<button class="btn ghost sm" data-act="avatar-remove">Remove</button>` : ''}</div></div>
      <form data-form="profile">
        <label>Name<input name="displayName" maxlength="40" value="${esc(me.displayName)}" required></label>
        <label>Bio<textarea name="bio" maxlength="160" rows="3" placeholder="Tell people about yourself">${esc(me.bio)}</textarea></label>
        <label>Profile colour</label>
        <div class="swatches">${ACCENTS.map((c) => `<label><input type="radio" name="accent" value="${c}" ${c.toLowerCase() === me.accent.toLowerCase() ? 'checked' : ''}><i style="background:${c}"></i></label>`).join('')}</div>
        <button class="btn primary" type="submit">Save profile</button>
      </form>
    </section>
    <section class="card set">
      <h3>Appearance</h3>
      <div class="seg">
        <button class="${dark ? 'on' : ''}" data-act="theme" data-theme="dark">${icon('moon')} Dark</button>
        <button class="${dark ? '' : 'on'}" data-act="theme" data-theme="light">${icon('sun')} Light</button>
      </div>
    </section>
    <section class="card set">
      <h3>Password</h3>
      <form data-form="password">
        <label>Current password<input name="currentPassword" type="password" autocomplete="current-password" required></label>
        <label>New password<input name="newPassword" type="password" autocomplete="new-password" minlength="8" required placeholder="at least 8 characters"></label>
        <button class="btn ghost" type="submit">Change password</button>
      </form>
    </section>
    <section class="card set">
      <h3>Account</h3>
      <p class="muted">Signed in as <b>@${esc(me.username)}</b></p>
      <button class="btn danger" data-act="logout">${icon('logout')} Log out</button>
    </section>
  </div>`;
}
function meChanged(me) {
  state.me = me;
  $$('.nav-av, .tabbar [data-nav="me"]').forEach((n) => (n.innerHTML = avatar(me, 26)));
}
forms.profile = async (form) => {
  const body = { displayName: form.displayName.value, bio: form.bio.value, accent: form.accent.value };
  const me = await busy($('button[type=submit]', form), () => api('PATCH', '/me', body));
  if (!me) return;
  meChanged(me);
  toast('Profile saved', 'good');
  viewSettings();
};
inputs['avatar-file'] = async (el) => {
  const file = el.files[0];
  if (!checkFile(file, { allowVideo: false })) return (el.value = '');
  const fd = new FormData();
  fd.append('media', file);
  const me = await attempt(() => api('POST', '/me/avatar', fd));
  if (!me) return;
  meChanged(me);
  toast('Photo updated', 'good');
  viewSettings();
};
actions['avatar-remove'] = async (el) => {
  const me = await busy(el, () => api('DELETE', '/me/avatar'));
  if (!me) return;
  meChanged(me);
  viewSettings();
};
actions.theme = (el) => {
  applyTheme(el.dataset.theme);
  viewSettings();
};
forms.password = async (form) => {
  const ok = await busy($('button[type=submit]', form), () =>
    api('POST', '/me/password', { currentPassword: form.currentPassword.value, newPassword: form.newPassword.value }));
  if (!ok) return;
  form.reset();
  toast('Password changed', 'good');
};
