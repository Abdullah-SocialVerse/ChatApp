// Hellohub — core helpers shared by every screen.
'use strict';

const state = {
  token: localStorage.getItem('hh_token'),
  me: null,
  chats: [],
  notifCount: 0,
  socket: null,
  online: new Set()
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

// ---------- text safety ----------
const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ESC[c]);

// Escapes text, then turns #tags, @names and links into clickable links.
function rich(text) {
  return esc(text)
    .replace(/(https?:\/\/[^\s<]+[^\s<.,!?)])/g, (url) => {
      const here = url.startsWith(location.origin + '/#/');
      return `<a href="${here ? url.slice(location.origin.length + 1) : url}" ${here ? '' : 'target="_blank" rel="noopener noreferrer"'}>${here ? 'View on Hellohub' : url}</a>`;
    })
    .replace(/(^|[\s(])#([\p{L}\p{N}_]{1,40})/gu, (m, pre, tag) => `${pre}<a href="#/tag/${encodeURIComponent(tag.toLowerCase())}">#${tag}</a>`)
    .replace(/(^|[\s(])@([a-zA-Z0-9_.]{3,20})/g, (m, pre, name) => `${pre}<a href="#/u/${name}">@${name}</a>`)
    .replace(/\n/g, '<br>');
}

// ---------- icons ----------
const ICONS = {
  home: '<path d="M3 11.5 12 4l9 7.5"/><path d="M5.5 10v9.5h13V10"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  clips: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="m10 8.5 5.5 3.5-5.5 3.5z"/>',
  chat: '<path d="M4 5.5h16v11H9.5L5 20.5v-4H4z"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5h4"/>',
  bookmark: '<path d="M6.5 3.5h11v17l-5.5-4-5.5 4z"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 20.5c1-4 4-6 8-6s7 2 8 6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  heart: '<path d="M12 20.5s-8-4.8-8-10.6A4.4 4.4 0 0 1 12 7.4a4.4 4.4 0 0 1 8 2.5c0 5.800-8 10.600-8 10.600z"/>',
  comment: '<path d="M20.500 11.500a8.500 8.500 0 0 1-12.600 7.400L3.500 20.500l1.600-4.400A8.500 8.500 0 1 1 20.500 11.500z"/>',
  send: '<path d="M21 3 10.500 13.500M21 3l-7 18-3.500-7.500L3 10z"/>',
  more: '<circle cx="5" cy="12" r="1.600"/><circle cx="12" cy="12" r="1.600"/><circle cx="19" cy="12" r="1.600"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  image: '<rect x="3.500" y="4.500" width="17" height="15" rx="3"/><circle cx="9" cy="10" r="1.600"/><path d="m4.500 17 5-4.500 4 3.500 2.500-2 3.500 3"/>',
  trash: '<path d="M4.500 6.500h15M9.500 6.500v-2h5v2M6.500 6.500l1 13h9l1-13"/>',
  edit: '<path d="M4 20l1-4.500L16.500 4l3.500 3.500L8.500 19z"/>',
  reply: '<path d="M9.500 6 4 11.500 9.500 17"/><path d="M4 11.500h9a7 7 0 0 1 7 7"/>',
  pin: '<path d="M9 3.500h6l-1 6 3.500 3.500h-11L10 9.500z"/><path d="M12 13v7.500"/>',
  copy: '<rect x="8.500" y="8.500" width="12" height="12" rx="2.500"/><path d="M15.500 5.500v-2h-12v12h2"/>',
  info: '<circle cx="12" cy="12" r="8.500"/><path d="M12 11v5.500M12 7.500v.500"/>',
  check: '<path d="m4.500 12.500 5 5 10-11"/>',
  checks: '<path d="m2.500 12.500 4.500 4.500L16 7M10.500 15.500 12 17l9.500-10"/>',
  logout: '<path d="M14 4.500h5.500v15H14M10 8l-4.500 4 4.500 4M5.500 12h10"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.500v2.500M12 19v2.500M2.500 12H5M19 12h2.500M5.300 5.300 7 7M17 17l1.700 1.700M5.300 18.700 7 17M17 7l1.700-1.700"/>',
  moon: '<path d="M20 14.500A8.500 8.500 0 0 1 9.500 4 8.500 8.500 0 1 0 20 14.500z"/>',
  users: '<circle cx="9" cy="8.500" r="3.500"/><path d="M2.500 20c.700-3.500 3-5.500 6.500-5.500s5.800 2 6.500 5.500"/><path d="M16 5.200a3.500 3.500 0 0 1 0 6.600M18 14.800c2 .700 3.200 2.500 3.600 5.200"/>',
  megaphone: '<path d="M4 9.500v5h3.500l8 4.500v-14l-8 4.500z"/><path d="M18.500 9a4 4 0 0 1 0 6"/>',
  volume: '<path d="M4 9.500v5h3.500l5 4v-13l-5 4z"/><path d="M16 9a4 4 0 0 1 0 6M18.500 6.500a7.500 7.500 0 0 1 0 11"/>',
  mute: '<path d="M4 9.500v5h3.500l5 4v-13l-5 4z"/><path d="m16.500 9.500 5 5M21.500 9.500l-5 5"/>',
  compass: '<circle cx="12" cy="12" r="8.500"/><path d="m15.500 8.500-2 5-5 2 2-5z"/>',
  eye: '<path d="M2.500 12s3.500-6.500 9.500-6.500 9.500 6.500 9.500 6.500-3.500 6.500-9.500 6.500S2.500 12 2.500 12z"/><circle cx="12" cy="12" r="2.800"/>',
  camera: '<path d="M4 7.500h3.500L9 5h6l1.500 2.500H20v12H4z"/><circle cx="12" cy="13" r="3.500"/>',
  hash: '<path d="M9.500 3.500 7.500 20.500M16.500 3.500l-2 17M4 9h16.500M3.500 15H20"/>'
};
const icon = (name, cls = '') =>
  `<svg class="ic ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] || ''}</svg>`;

// ---------- small UI pieces ----------
function avatar(u, size = 40, extra = '') {
  const px = `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.4)}px;`;
  const isMe = state.me && u && u.id === state.me.id;
  const dot = u && u.id && !isMe && state.online.has(u.id) && size >= 36 && size <= 64 ? '<i class="on-dot"></i>' : '';
  if (u && u.avatar) return `<span class="av ${extra}" style="${px}"><img src="${esc(u.avatar)}" alt="" loading="lazy">${dot}</span>`;
  const name = (u && (u.displayName || u.name || u.username)) || '?';
  return `<span class="av ${extra}" style="${px}background:${esc((u && u.accent) || '#7c5cff')}">${esc(name.trim().charAt(0).toUpperCase())}${dot}</span>`;
}

function timeAgo(ts) {
  const s = Math.max(0, (Date.now() - ts) / 1000);
  if (s < 45) return 'now';
  if (s < 3600) return Math.round(s / 60) + 'm';
  if (s < 86400) return Math.round(s / 3600) + 'h';
  if (s < 7 * 86400) return Math.round(s / 86400) + 'd';
  return new Date(ts).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: s > 300 * 86400 ? 'numeric' : undefined });
}
const clock = (ts) => new Date(ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
function dayLabel(ts) {
  const d = new Date(ts);
  const today = new Date();
  const diff = Math.round((new Date(today.toDateString()) - new Date(d.toDateString())) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}
const count = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace('.0', '') + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'K' : String(n));
const plural = (n, word) => `${count(n)} ${word}${n === 1 ? '' : 's'}`;

function toast(message, kind = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = message;
  const box = $('#toasts');
  while (box.children.length >= 2) box.firstChild.remove();
  box.appendChild(el);
  setTimeout(() => el.classList.add('out'), 3200);
  setTimeout(() => el.remove(), 3600);
}

const emptyState = (iconName, title, text, action = '') =>
  `<div class="empty">${icon(iconName)}<h3>${esc(title)}</h3><p>${esc(text)}</p>${action}</div>`;
const spinner = '<div class="spin-wrap"><i class="spin"></i></div>';

// ---------- API ----------
async function api(method, path, body) {
  const opts = { method, headers: {} };
  if (state.token) opts.headers.Authorization = 'Bearer ' + state.token;
  if (body instanceof FormData) opts.body = body;
  else if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch('/api' + path, opts);
  } catch (e) {
    throw new Error('No connection. Check your internet and try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && state.me) {
    logout();
    throw new Error('Please log in again');
  }
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}

// Runs an action and shows a toast if it fails. Returns undefined on failure.
async function attempt(fn) {
  try {
    return await fn();
  } catch (e) {
    toast(e.message, 'bad');
    return undefined;
  }
}

// Disables a button while its request is running so it can't be sent twice.
async function busy(button, fn) {
  if (!button || button.disabled) return undefined;
  button.disabled = true;
  button.classList.add('is-busy');
  try {
    return await attempt(fn);
  } finally {
    button.disabled = false;
    button.classList.remove('is-busy');
  }
}

// ---------- modals ----------
function openModal(html, { cls = '', onClose } = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'modal-wrap';
  wrap.innerHTML = `<div class="modal ${cls}" role="dialog" aria-modal="true">${html}</div>`;
  wrap.close = () => {
    if (!wrap.isConnected) return;
    wrap.remove();
    if (onClose) onClose();
  };
  wrap.addEventListener('mousedown', (e) => {
    if (e.target === wrap) wrap.close();
  });
  $('#modals').appendChild(wrap);
  const first = $('[autofocus]', wrap);
  if (first) first.focus();
  return wrap;
}
const closeModal = (el) => {
  const wrap = el && el.closest('.modal-wrap');
  if (wrap) wrap.close();
};
const closeAllModals = () => $$('.modal-wrap').forEach((m) => m.close());
const modalHead = (title) =>
  `<header class="modal-head"><h2>${esc(title)}</h2><button class="icon-btn" data-act="close-modal" aria-label="Close">${icon('x')}</button></header>`;

function confirmBox(title, text, okLabel = 'Confirm', danger = true) {
  return new Promise((resolve) => {
    let answer = false;
    const m = openModal(
      `<div class="confirm"><h2>${esc(title)}</h2><p>${esc(text)}</p>
       <div class="row-end"><button class="btn ghost" data-no>Cancel</button>
       <button class="btn ${danger ? 'danger' : 'primary'}" data-yes autofocus>${esc(okLabel)}</button></div></div>`,
      { cls: 'small', onClose: () => resolve(answer) }
    );
    $('[data-yes]', m).onclick = () => {
      answer = true;
      m.close();
    };
    $('[data-no]', m).onclick = () => m.close();
  });
}

// A small menu that pops up next to the button that opened it.
function openMenu(anchor, items) {
  closeMenu();
  const menu = document.createElement('div');
  menu.className = 'menu';
  menu.innerHTML = items
    .filter(Boolean)
    .map((it, i) => (it.html ? it.html : `<button data-i="${i}" class="${it.danger ? 'danger' : ''}">${icon(it.icon)}<span>${esc(it.label)}</span></button>`))
    .join('');
  document.body.appendChild(menu);
  const list = items.filter(Boolean);
  menu.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-i]');
    if (!b) return;
    closeMenu();
    list[Number(b.dataset.i)].run();
  });
  const r = anchor.getBoundingClientRect();
  const w = menu.offsetWidth;
  const h = menu.offsetHeight;
  let left = Math.min(Math.max(8, r.right - w), innerWidth - w - 8);
  let top = r.bottom + 6;
  if (top + h > innerHeight - 8) top = Math.max(8, r.top - h - 6);
  menu.style.left = left + 'px';
  menu.style.top = top + 'px';
  setTimeout(() => document.addEventListener('mousedown', menuAway), 0);
  return menu;
}
function menuAway(e) {
  if (!e.target.closest('.menu')) closeMenu();
}
function closeMenu() {
  $$('.menu').forEach((m) => m.remove());
  document.removeEventListener('mousedown', menuAway);
}

// ---------- event wiring ----------
// Buttons carry data-act="name"; forms carry data-form="name".
const actions = {};
const forms = {};
const inputs = {};

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const fn = actions[el.dataset.act];
  if (!fn) return;
  if (el.tagName !== 'A' && el.tagName !== 'LABEL') e.preventDefault();
  fn(el, e);
});
document.addEventListener('submit', (e) => {
  const form = e.target.closest('[data-form]');
  if (!form) return;
  e.preventDefault();
  const fn = forms[form.dataset.form];
  if (fn) fn(form, e);
});
const onInput = (e) => {
  const el = e.target.closest('[data-input]');
  // File pickers and checkboxes fire both "input" and "change"; handle them once.
  const once = e.target.type === 'file' || e.target.type === 'checkbox' || e.target.tagName === 'SELECT';
  if (once && e.type === 'input') return;
  if (el && inputs[el.dataset.input]) inputs[el.dataset.input](el, e);
};
document.addEventListener('input', onInput);
document.addEventListener('change', (e) => {
  if (e.target.type === 'file' || e.target.type === 'checkbox' || e.target.tagName === 'SELECT') onInput(e);
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  if ($('.menu')) return closeMenu();
  const open = $$('.modal-wrap');
  if (open.length) open[open.length - 1].close();
});

actions['close-modal'] = (el) => closeModal(el);

const debounce = (fn, ms = 250) => {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
};

// ---------- theme ----------
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme;
  localStorage.setItem('hh_theme', theme);
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.content = theme === 'light' ? '#fff7f2' : '#120f1c';
}
applyTheme(localStorage.getItem('hh_theme') || 'dark');

// File picker helper: checks the file and returns a preview URL.
function checkFile(file, { allowVideo = true } = {}) {
  if (!file) return null;
  const isImage = ['image/jpeg', 'image/png', 'image/gif', 'image/webp'].includes(file.type);
  const isVideo = ['video/mp4', 'video/webm', 'video/quicktime'].includes(file.type);
  if (!isImage && !(isVideo && allowVideo)) {
    toast(allowVideo ? 'Use a JPG, PNG, GIF or WebP image, or an MP4 or WebM video' : 'Use a JPG, PNG, GIF or WebP image', 'bad');
    return null;
  }
  if (isImage && file.size > 10 * 1024 * 1024) return toast('Images can be up to 10 MB', 'bad'), null;
  if (isVideo && file.size > 40 * 1024 * 1024) return toast('Videos can be up to 40 MB', 'bad'), null;
  return { url: URL.createObjectURL(file), type: isImage ? 'image' : 'video' };
}
