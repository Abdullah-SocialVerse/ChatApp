// Hellohub — start-up, page routing and the live connection.
'use strict';

const ROUTES = {
  home: viewHome,
  explore: viewExplore,
  clips: viewClips,
  chats: viewChats,
  notifications: viewNotifications,
  saved: viewSaved,
  settings: viewSettings,
  u: viewProfile,
  post: viewPost,
  tag: viewTag
};

function route() {
  if (!state.me) return;
  closeMenu();
  closeAllModals();
  const [name = 'home', arg] = location.hash.replace(/^#\/?/, '').split('/');
  const fn = ROUTES[name] || viewHome;
  const key = ROUTES[name] ? name : 'home';
  if (key !== 'clips' && clipObserver) {
    clipObserver.disconnect();
    clipObserver = null;
  }
  if (key !== 'chats') view().innerHTML = '';
  view().className = 'view-' + key;
  document.body.dataset.route = key + (key === 'chats' && arg ? '-open' : '');
  const mine = key === 'u' && arg && arg.toLowerCase() === state.me.username.toLowerCase();
  $$('[data-nav]').forEach((a) => a.classList.toggle('on', a.dataset.nav === (mine ? 'me' : key)));
  if (key !== 'chats') scrollTo(0, 0);
  fn(arg ? decodeURIComponent(arg) : undefined);
}
window.addEventListener('hashchange', route);

function connectSocket() {
  if (state.socket) state.socket.disconnect();
  const socket = io({ auth: { token: state.token } });
  state.socket = socket;
  socket.on('presence:list', (ids) => {
    state.online = new Set(ids);
    refreshStatus();
  });
  socket.on('notification:new', async () => {
    const res = await api('GET', '/notifications/unread').catch(() => null);
    if (!res) return;
    state.notifCount = res.count;
    refreshBadges();
    if (location.hash === '#/notifications') viewNotifications();
  });
  // After a dropped connection, refresh anything that may have changed.
  socket.io.on('reconnect', () => {
    loadChats();
    if (chat.id && location.hash.startsWith('#/chats/')) {
      chat.info = null;
      openChat(chat.id);
    }
  });
  bindChatSocket(socket);
}

async function startApp() {
  renderShell();
  route();
  connectSocket();
  const [unread] = await Promise.all([api('GET', '/notifications/unread').catch(() => ({ count: 0 })), loadChats()]);
  state.notifCount = unread.count;
  refreshBadges();
}

(async function boot() {
  if (!state.token) return renderAuth();
  $('#app').innerHTML = '<div class="boot"><img src="/icon.svg" alt="Hellohub"></div>';
  try {
    state.me = await api('GET', '/me');
  } catch (e) {
    if (!state.token) return; // api() already logged us out
    localStorage.removeItem('hh_token');
    state.token = null;
    return renderAuth();
  }
  startApp();
})();
