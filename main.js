const DEFAULTS = {
  superUser: 'admin@lc.com',
  superPass: 'Edwin@1990',
  adminPass: 'ladiesadmin',
  chatPaused: false,
  announcement: '',
  announcementAt: 0,
  maxImageMB: 1,
  maxImages: 2,
  theme: 'light'
};

const ALL_DUTIES = {
  moderate_posts: 'Moderate posts',
  moderate_comments: 'Moderate comments',
  identity_reveal: 'Reveal anonymous authors',
  reply_inbox: 'Reply to Admin Inbox',
  announcements: 'Send announcements',
  pause_chat: 'Pause chat globally',
  mute_user: 'Mute a single user',
  view_stats: 'View stats & traffic',
  warn_user: 'Warn users',
  ban_user: 'Ban / suspend users'
};

const db = {
  users: {}, posts: [], messages: [], notifs: [],
  settings: Object.assign({}, DEFAULTS), presence: {}
};

const state = {
  user: null, admin: null, activeSection: 'feed',
  chatWith: null, openComments: {},
  logoTaps: 0, logoTimer: null, online: false
};

let pendingSaveKeys = new Set();
let dirtyKeys = new Set();
let saveTimer = null;

async function apiLoad() {
  try {
    const r = await fetch('/api/state', { cache: 'no-store' });
    if (!r.ok) throw 0;
    const d = await r.json();
    if (d.users && !dirtyKeys.has('users')) db.users = d.users;
    if (d.posts && !dirtyKeys.has('posts')) db.posts = d.posts;
    if (d.messages && !dirtyKeys.has('messages')) db.messages = d.messages;
    if (d.notifs && !dirtyKeys.has('notifs')) db.notifs = d.notifs;
    if (d.settings && !dirtyKeys.has('settings')) db.settings = Object.assign({}, DEFAULTS, d.settings);
    if (d.presence) db.presence = d.presence;
    state.online = true;
  } catch (e) {
    state.online = false;
  }
  applyTheme(db.settings.theme || 'light');
}

function apiSave(keys) {
  (keys || ['users', 'posts', 'messages', 'notifs', 'settings']).forEach(k => {
    pendingSaveKeys.add(k);
    dirtyKeys.add(k);
  });
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    const keysToSave = Array.from(pendingSaveKeys);
    pendingSaveKeys.clear();
    if (!keysToSave.length) return;
    const payload = {};
    keysToSave.forEach(k => payload[k] = db[k]);
    try {
      await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
    } catch (e) {}
    keysToSave.forEach(k => {
      if (!pendingSaveKeys.has(k)) dirtyKeys.delete(k);
    });
  }, 60);
}
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function now() { return Date.now(); }

function saveSession(username) {
  try { localStorage.setItem('lc_session_user', username); } catch (e) {}
  try { sessionStorage.setItem('lc_session_user', username); } catch (e) {}
  document.cookie = 'lc_session_user=' + encodeURIComponent(username) + '; path=/; max-age=2592000; SameSite=Lax';
}
function getSession() {
  let u = null;
  try { u = localStorage.getItem('lc_session_user'); } catch (e) {}
  if (!u) { try { u = sessionStorage.getItem('lc_session_user'); } catch (e) {} }
  if (!u) {
    const m = document.cookie.match(/(?:^|;\s*)lc_session_user=([^;]+)/);
    if (m) u = decodeURIComponent(m[1]);
  }
  return u || null;
}
function clearSession() {
  try { localStorage.removeItem('lc_session_user'); } catch (e) {}
  try { sessionStorage.removeItem('lc_session_user'); } catch (e) {}
  document.cookie = 'lc_session_user=; path=/; max-age=0; SameSite=Lax';
}

function isValidRealName(name) {
  const n = String(name || '').trim();
  if (n.length < 4 || n.length > 60) return false;
  if (!/^[A-Za-z\u00C0-\u024F' -]+$/.test(n)) return false;
  const parts = n.split(/\s+/).filter(Boolean);
  return parts.length >= 2;
}

function isStrongPassword(pass) {
  const p = String(pass || '');
  return p.length >= 8 &&
    /[a-z]/.test(p) &&
    /[A-Z]/.test(p) &&
    /[0-9]/.test(p) &&
    /[^A-Za-z0-9]/.test(p);
}

function actorId() {
  if (state.user) return state.user;
  if (state.admin) return state.admin.type === 'super' ? 'admin' : state.admin.username;
  return null;
}

function displayNameOf(u) {
  if (!u) return 'Anonymous';
  if (u === 'admin') return '👑 Founder / Admin';
  if (u === db.settings.superUser) return '👑 Founder';
  return db.users[u]?.displayName || u;
}

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function timeAgo(ts) {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return 'just now';
  const m = Math.floor(s / 60);
  if (m < 60) return m + 'm ago';
  const h = Math.floor(m / 60);
  if (h < 24) return h + 'h ago';
  return Math.floor(h / 24) + 'd ago';
}

let toastT;
function toast(msg) {
  const t = document.getElementById('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.add('hidden'), 2600);
}

function openModal(html) {
  document.getElementById('modal-box').innerHTML = html;
  document.getElementById('modal-backdrop').classList.remove('hidden');
}
function closeModal() {
  document.getElementById('modal-backdrop').classList.add('hidden');
  document.getElementById('modal-box').classList.remove('img-modal');
}

function openLightbox(src) {
  openModal(`
    <div style="text-align:center">
      <img src="${src}" alt="Full photo"
        style="width:100%;max-height:76vh;object-fit:contain;border-radius:14px;display:block;margin:0 auto">
      <div class="modal-actions" style="margin-top:12px">
        <button class="btn btn-ghost" onclick="closeModal()">Close</button>
      </div>
    </div>
  `);
  document.getElementById('modal-box').classList.add('img-modal');
}

function avatarHTML(username, size) {
  const cls = 'avatar ' + (size || '');
  if (username === 'admin') {
    return `<div class="${cls} avatar-fallback" style="background:linear-gradient(135deg,#7b2d6b,#c9184a)">🛡️</div>`;
  }
  const u = db.users[username];
  if (u && u.avatar) return `<img class="${cls}" src="${u.avatar}" alt="">`;
  const name = u ? (u.displayName || username) : username;
  const colors = ['#ff4d8d','#c9184a','#b983ff','#7b2d6b','#f2b880','#ff8fb1'];
  const c = colors[(username || '').length % colors.length];
  return `<div class="${cls} avatar-fallback" style="background:${c}">${esc(name.slice(0,2).toUpperCase())}</div>`;
}

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme === 'dark' ? 'dark' : 'light');
  const b = document.getElementById('theme-btn');
  if (b) b.textContent = theme === 'dark' ? '☀️' : '🌙';
  db.settings.theme = theme;
}

function toggleTheme() {
  const next = db.settings.theme === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  apiSave(['settings']);
}

function onlineUsers() {
  const cutoff = now() - 45000;
  return Object.keys(db.presence).filter(u => db.presence[u] > cutoff);
}

function adminUnreadCount() {
  return db.messages.filter(m => m.to === 'admin' && !m.read).length;
}

function refreshBadges() {
  const oc = document.getElementById('online-count');
  if (oc) oc.textContent = onlineUsers().length;

  const nb = state.user ? db.notifs.filter(n => n.user === state.user && !n.read).length : 0;
  const bell = document.getElementById('notif-badge');
  if (bell) {
    bell.textContent = nb;
    bell.classList.toggle('hidden', nb === 0);
  }

  const mb = state.user ? db.messages.filter(m => m.to === state.user && !m.read).length : 0;
  const cb = document.getElementById('chat-badge');
  if (cb) {
    cb.textContent = mb;
    cb.classList.toggle('hidden', mb === 0);
  }
}

function showOnline() {
  const on = onlineUsers();
  const rows = on.map(u => `
    <div class="online-row">
      ${avatarHTML(u, 'small')}
      <div>
        <div class="online-name">${esc(displayNameOf(u))}</div>
        <div class="online-sub">@${esc(u)} • ${esc(db.users[u]?.location || 'Unknown')}</div>
      </div>
      <span class="online-pill">Online</span>
    </div>
  `).join('') || '<div class="empty">No one is online right now</div>';

  openModal(`
    <h3>Who's online</h3>
    <p class="modal-sub">${on.length} active now</p>
    ${rows}
    <div class="modal-actions"><button class="btn btn-ghost" onclick="closeModal()">Close</button></div>
  `);
}

function showRegister() {
  document.getElementById('login-form').classList.add('hidden');
  document.getElementById('register-form').classList.remove('hidden');
}
function showLogin() {
  document.getElementById('register-form').classList.add('hidden');
  document.getElementById('login-form').classList.remove('hidden');
}

function register() {
  const username = document.getElementById('reg-user').value.trim().toLowerCase();
  const displayName = document.getElementById('reg-name').value.trim();
  const pass = document.getElementById('reg-pass').value;
  const location = document.getElementById('reg-location').value.trim();

  if (!username || !/^[a-z0-9_.]{3,20}$/.test(username)) {
    return toast('Username: 3–20 chars, letters/numbers/_/.');
  }
  if (!isValidRealName(displayName)) {
    return toast('Enter your real full name (First & Last, letters only)');
  }
  if (!isStrongPassword(pass)) {
    return toast('Password needs 8+ chars, uppercase, lowercase, number & symbol');
  }
  if (!location) return toast('Please enter your city / location');
  if (db.users[username]) return toast('Username already taken');

  db.users[username] = {
    username, password: pass, displayName, realName: displayName,
    nameVerified: true, location, avatar: '', bio: '',
    friends: [], friendRequests: [],
    role: 'user', duties: {},
    muted: false, banned: false,
    createdAt: now(), lastActive: now()
  };
  apiSave(['users']);
  toast('Welcome to Ladies Corner 🌸');
  showLogin();
  document.getElementById('login-user').value = username;
  document.getElementById('reg-user').value = '';
  document.getElementById('reg-name').value = '';
  document.getElementById('reg-pass').value = '';
  document.getElementById('reg-location').value = '';
}

function login() {
  const username = document.getElementById('login-user').value.trim().toLowerCase();
  const pass = document.getElementById('login-pass').value;
  const u = db.users[username];
  if (!u || u.password !== pass) return toast('Wrong username or password');
  if (u.banned) return toast('Your account is suspended');

  state.user = username;
  saveSession(username);
  u.lastActive = now();
  apiSave(['users']);

  enterApp();
  setTimeout(checkAnnouncementPopup, 600);
}

function enterApp() {
  document.getElementById('auth-screen').classList.add('hidden');
  document.getElementById('app').classList.remove('hidden');
  renderHeaderAvatar();
  showSection('feed');
  loadAnnouncement();
  beat();
  refreshBadges();
  setTimeout(checkAnnouncementPopup, 600);
}

function logout() {
  if (state.user) {
    delete db.presence[state.user];
    apiSave(['presence']);
  }
  state.user = null;
  state.chatWith = null;
  clearSession();
  document.getElementById('app').classList.add('hidden');
  document.getElementById('auth-screen').classList.remove('hidden');
  document.getElementById('login-pass').value = '';
}

function beat() {
  if (!state.user) return;
  db.presence[state.user] = now();
  fetch('/api/ping', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ user: state.user })
  }).catch(() => {});
  refreshBadges();
}

document.addEventListener('visibilitychange', () => {
  if (!document.hidden && state.user) {
    beat();
    pollTick();
  }
});

function onLogoTap(e) {
  if (e) e.preventDefault();
  state.logoTaps++;
  clearTimeout(state.logoTimer);
  state.logoTimer = setTimeout(() => { state.logoTaps = 0; }, 1200);
  if (state.logoTaps >= 6) {
    state.logoTaps = 0;
    openSuperLogin();
  }
}

function openSuperLogin() {
  openModal(`
    <h3>Founder Access</h3>
    <p class="modal-sub">Super Admin login</p>
    <input type="text" id="super-user" placeholder="Super admin email" value="${esc(db.settings.superUser)}">
    <input type="password" id="super-pass" placeholder="Password">
    <div class="modal-actions">
      <button class="btn btn-ghost" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary" onclick="superLogin()">Unlock</button>
    </div>
  `);
  setTimeout(() => document.getElementById('super-pass')?.focus(), 80);
}

function superLogin() {
  const u = (document.getElementById('super-user').value || '').trim();
  const p = document.getElementById('super-pass').value || '';
  const s = db.settings;
  const okUser = u.toLowerCase() === String(s.superUser || DEFAULTS.superUser).toLowerCase();
  const okPass = p === String(s.superPass || DEFAULTS.superPass);
  if (!okUser || !okPass) return toast('Invalid founder credentials');

  state.admin = { type: 'super', username: s.superUser };
  adminTab = 'overview';
  closeModal();
  openAdminPanel();
}

function openAdminLogin() {
  openModal(`
    <h3>Admin Access</h3>
    <p class="modal-sub">Regular admin login</p>
    <input type="text" id="adm-user" placeholder="Admin username">
    <input type="password" id="adm-pass" placeholder="Password">
    <div class="modal-actions">
      <button class="btn btn-ghost" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary" onclick="adminLogin()">Unlock</button>
    </div>
  `);
  setTimeout(() => document.getElementById('adm-user')?.focus(), 80);
}

function adminLogin() {
  const u = (document.getElementById('adm-user').value || '').trim().toLowerCase();
  const p = document.getElementById('adm-pass').value || '';
  const s = db.settings;

  if (u === String(s.superUser).toLowerCase() && p === s.superPass) {
    state.admin = { type: 'super', username: s.superUser };
    adminTab = 'overview';
    closeModal();
    return openAdminPanel();
  }

  const target = db.users[u];
  if (target && target.role === 'admin' && target.password === p) {
    state.admin = { type: 'admin', username: u };
    adminTab = 'overview';
    closeModal();
    return openAdminPanel();
  }

  if (p === s.adminPass) {
    const firstAdmin = Object.keys(db.users).find(x => db.users[x].role === 'admin');
    if (firstAdmin) {
      state.admin = { type: 'admin', username: firstAdmin };
      adminTab = 'overview';
      closeModal();
      return openAdminPanel();
    }
  }

  toast('Not an admin account');
}

function showSection(id) {
  state.activeSection = id;
  document.querySelectorAll('.section').forEach(s => s.classList.add('hidden'));
  const el = document.getElementById(id);
  if (el) el.classList.remove('hidden');
  document.querySelectorAll('.nav-item').forEach(b => {
    b.classList.toggle('active', b.dataset.section === id);
  });
  if (id === 'feed') renderFeed();
  if (id === 'inbox') renderConversations();
  if (id === 'friends') renderFriends();
  if (id === 'profile') renderProfile();
  window.scrollTo(0, 0);
}

function renderHeaderAvatar() {
  const el = document.getElementById('hdr-avatar');
  if (el && state.user) el.innerHTML = avatarHTML(state.user, '');
}

function compressImage(file, maxBytes) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject();
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject();
      img.onload = () => {
        let w = img.width, h = img.height;
        const MAXD = 1600;
        if (Math.max(w, h) > MAXD) {
          const r = MAXD / Math.max(w, h);
          w = Math.round(w * r); h = Math.round(h * r);
        }
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, w, h);
        let q = 0.85, out = c.toDataURL('image/jpeg', q);
        const bytes = d => Math.floor((d.length - d.indexOf(',')) * 0.75);
        while (bytes(out) > maxBytes && q > 0.3) {
          q -= 0.1;
          out = c.toDataURL('image/jpeg', q);
        }
        resolve(out);
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function onPostImages(e) {
  const files = Array.from(e.target.files || []);
  const maxN = db.settings.maxImages || 2;
  if (pendingImages.length + files.length > maxN) toast(`Max ${maxN} photos`);
  files.slice(0, Math.max(0, maxN - pendingImages.length)).forEach(f => {
    compressImage(f, (db.settings.maxImageMB || 1) * 1024 * 1024)
      .then(url => { pendingImages.push(url); renderImgPreview(); })
      .catch(() => toast('Could not process image'));
  });
  e.target.value = '';
}

function renderImgPreview() {
  const el = document.getElementById('img-preview');
  if (!el) return;
  el.innerHTML = pendingImages.map((u, i) =>
    `<div><img src="${u}"><button onclick="pendingImages.splice(${i},1);renderImgPreview()">✕</button></div>`
  ).join('');
}

function createPost() {
  if (!state.user) return toast('Login first');
  const text = document.getElementById('post-text').value.trim();
  const anon = document.getElementById('post-anon').checked;
  if (!text && !pendingImages.length) return toast('Write something or add a photo');

  db.posts.unshift({
    id: uid(), author: state.user, anonymous: anon, text,
    images: pendingImages.slice(), createdAt: now(),
    likes: [], comments: [], hidden: false
  });
  apiSave(['posts']);
  document.getElementById('post-text').value = '';
  document.getElementById('post-anon').checked = false;
  pendingImages = [];
  renderImgPreview();
  toast(anon ? 'Posted anonymously 🌸' : 'Posted 🌸');
  showSection('feed');
}

function isAdminNow() {
  if (state.admin) return true;
  return !!(state.user && db.users[state.user]?.role === 'admin');
}

function canRevealNow() {
  if (state.admin) {
    if (state.admin.type === 'super') return true;
    return !!db.users[state.admin.username]?.duties?.identity_reveal;
  }
  return !!(state.user && db.users[state.user]?.role === 'admin' && db.users[state.user]?.duties?.identity_reveal);
}

function renderFeed() {
  const c = document.getElementById('posts-container');
  if (!c) return;
  const list = db.posts.filter(p => !p.hidden);
  if (!list.length) {
    c.innerHTML = '<div class="empty">No posts yet.<br>Be the first sister to share 💗</div>';
    return;
  }
  c.innerHTML = list.map(renderPost).join('');
}

function refreshPost(id) {
  const p = db.posts.find(x => x.id === id);
  if (!p) return;
  document.querySelectorAll(`[data-post="${id}"]`).forEach(el => {
    el.outerHTML = renderPost(p);
  });
}

function renderPost(p) {
  const viewer = actorId();
  const authorName = p.anonymous ? 'Anonymous Sister' : displayNameOf(p.author);
  const likes = p.likes || [];
  const comments = p.comments || [];
  const liked = viewer && likes.includes(viewer);
  const open = !!state.openComments[p.id];
  const canReveal = canRevealNow();
  const canDelete = (p.author === viewer && viewer) || isAdminNow();

  return `
    <article class="post-card" data-post="${p.id}">
      <div class="post-head">
        <div class="post-who ${p.anonymous ? '' : 'clickable'}"
          ${p.anonymous ? '' : `onclick="openUserProfile('${p.author}')"`}>
          ${p.anonymous
            ? `<div class="avatar avatar-fallback" style="background:#b983ff">?</div>`
            : avatarHTML(p.author)}
          <div>
            <div class="post-name">
              ${esc(authorName)}
              ${p.anonymous ? '<span class="chip alt">anonymous</span>' : ''}
              ${p.anonymous && canReveal ? `<span class="chip">real: @${esc(p.author)}</span>` : ''}
            </div>
            <div class="post-time">${timeAgo(p.createdAt)}</div>
          </div>
        </div>
        ${canDelete ? `<button class="icon-ghost" onclick="event.stopPropagation();deletePost('${p.id}')">🗑️</button>` : ''}
      </div>
      ${p.text ? `<div class="post-text">${esc(p.text)}</div>` : ''}
      ${p.images?.length ? `<div class="post-images">${p.images.map(i => `<img src="${i}" onclick="openLightbox(this.src)">`).join('')}</div>` : ''}
      <div class="post-actions">
        <button class="act ${liked ? 'on' : ''}" onclick="toggleLike('${p.id}')">${liked ? '❤️' : '🤍'} ${likes.length}</button>
        <button class="act" onclick="state.openComments['${p.id}']=!state.openComments['${p.id}'];refreshPost('${p.id}')">💬 ${comments.length}</button>
      </div>
      ${open ? renderComments(p) : ''}
    </article>
  `;
}

function renderComments(p) {
  const canReveal = canRevealNow();
  const list = (p.comments || []).map(c => `
    <div class="comment">
      <div onclick="${c.anonymous ? '' : `openUserProfile('${c.author}')`}" style="cursor:pointer">
        ${c.anonymous ? `<div class="avatar small avatar-fallback" style="background:#b983ff">?</div>` : avatarHTML(c.author, 'small')}
      </div>
      <div class="comment-body">
        <div class="comment-author">
          <span ${c.anonymous ? '' : `onclick="openUserProfile('${c.author}')" style="cursor:pointer"`}>
            ${esc(c.anonymous ? 'Anonymous Sister' : displayNameOf(c.author))}
          </span>
          ${c.anonymous ? '<span class="chip alt">anon</span>' : ''}
          ${c.anonymous && canReveal ? `<span class="chip">real: @${esc(c.author)}</span>` : ''}
          <span class="post-time">${timeAgo(c.createdAt)}</span>
        </div>
        <div class="comment-text">${esc(c.text)}</div>
      </div>
      ${(c.author === actorId() || isAdminNow()) ? `<button class="icon-ghost" onclick="deleteComment('${p.id}','${c.id}')">🗑️</button>` : ''}
    </div>
  `).join('');

  return `
    <div class="comments">
      ${list || '<div class="empty" style="padding:12px">No comments yet</div>'}
      <div class="comment-box">
        <input type="text" class="cmt-input" id="cmt-${p.id}"
          value="${esc(commentDrafts[p.id] || '')}"
          placeholder="Write a comment..."
          oninput="commentDrafts['${p.id}']=this.value"
          onkeydown="if(event.key==='Enter'){event.preventDefault();addComment('${p.id}', this)}">
        <label class="anon-check">
          <input type="checkbox" class="cmt-anon" id="cmt-anon-${p.id}">
          <span>Comment anonymously</span>
        </label>
        <button type="button" class="btn btn-primary btn-sm" onclick="addComment('${p.id}', this)">Reply</button>
      </div>
    </div>
  `;
}
function addComment(postId, el) {
  const user = actorId();
  if (!user) return toast('Login first');

  const card = el && el.closest ? el.closest('.post-card') : document.querySelector(`[data-post="${postId}"]`);
  const input = card ? card.querySelector('.cmt-input') : document.getElementById('cmt-' + postId);
  const text = input ? input.value.trim() : '';
  if (!text) return toast('Write a comment first');

  const anonEl = card ? card.querySelector('.cmt-anon') : document.getElementById('cmt-anon-' + postId);
  const anon = anonEl ? anonEl.checked : false;

  const p = db.posts.find(x => x.id === postId);
  if (!p) return;
  if (!p.comments) p.comments = [];
  p.comments.push({ id: uid(), author: user, anonymous: anon, text, createdAt: now() });
  delete commentDrafts[postId];

  const actor = anon ? 'Someone' : displayNameOf(user);
  if (p.author !== user) {
    addNotif(p.author, {
      type: 'comment',
      text: `${actor} commented on your post`,
      postId: p.id,
      from: user
    });
  }
  const prev = new Set(
    p.comments.slice(0, -1).map(c => c.author).filter(a => a !== user && a !== p.author)
  );
  prev.forEach(a => addNotif(a, {
    type: 'reply',
    text: `${actor} replied on a post you commented on`,
    postId: p.id,
    from: user
  }));

  apiSave(['posts', 'notifs']);
  refreshPost(postId);
  toast(anon ? 'Replied anonymously 🌸' : 'Reply posted 🌸');
}

function toggleLike(id) {
  const user = actorId();
  if (!user) return;
  const p = db.posts.find(x => x.id === id);
  if (!p) return;
  if (!p.likes) p.likes = [];
  const i = p.likes.indexOf(user);
  if (i >= 0) p.likes.splice(i, 1);
  else p.likes.push(user);
  apiSave(['posts']);
  refreshPost(id);
}

function deletePost(id) {
  db.posts = db.posts.filter(p => p.id !== id);
  apiSave(['posts']);
  if (!document.getElementById('admin-panel').classList.contains('hidden')) renderAdminTab();
  else renderFeed();
}

function deleteComment(postId, commentId) {
  const p = db.posts.find(x => x.id === postId);
  if (!p) return;
  p.comments = (p.comments || []).filter(c => c.id !== commentId);
  apiSave(['posts']);
  if (!document.getElementById('admin-panel').classList.contains('hidden')) renderAdminTab();
  else refreshPost(postId);
}

function addNotif(username, payload) {
  if (!username || username === actorId()) return;
  db.notifs.unshift(Object.assign({ id: uid(), user: username, read: false, createdAt: now() }, payload));
  apiSave(['notifs']);
}

function openNotifications() {
  const mine = db.notifs.filter(n => n.user === state.user);
  db.notifs.forEach(n => { if (n.user === state.user) n.read = true; });
  apiSave(['notifs']);
  refreshBadges();

  const list = mine.slice(0, 40).map(n => `
    <div class="notif-item" onclick="openNotif('${n.id}')">
      <div class="notif-dot ${n.read ? '' : 'unread'}"></div>
      <div>
        <div class="notif-text">${esc(n.text)}</div>
        <div class="notif-time">${timeAgo(n.createdAt)}</div>
      </div>
    </div>
  `).join('');

  openModal(`
    <h3>Notifications</h3>
    <div class="notif-list">${list || '<div class="empty">No notifications yet</div>'}</div>
    <div class="modal-actions"><button class="btn btn-ghost" onclick="closeModal()">Close</button></div>
  `);
}

function openNotif(id) {
  const n = db.notifs.find(x => x.id === id);
  if (!n) return;
  closeModal();

  if (n.type === 'announcement') {
    openAnnouncementModal(n.announcement || db.settings.announcement, n.announcementAt || db.settings.announcementAt);
    return;
  }
  if (n.type === 'friend_request' || n.type === 'friend_accept') {
    showSection('friends');
    renderFriends();
    if (n.from) openUserProfile(n.from);
    return;
  }
  if (n.type === 'message' || n.type === 'admin_message') {
    showSection('inbox');
    openChat(n.from === 'admin' ? 'admin' : n.from);
  } else if (n.postId) {
    state.openComments[n.postId] = true;
    showSection('feed');
  }
}

function renderConversations() {
  const my = state.user;
  const partners = {};
  db.messages.forEach(m => {
    if (m.from === my && m.to !== my) partners[m.to] = true;
    if (m.to === my && m.from !== my) partners[m.from] = true;
  });
  delete partners['admin'];

  const list = Object.keys(partners).map(p => {
    const conv = db.messages.filter(m => (m.from === my && m.to === p) || (m.from === p && m.to === my));
    const last = conv[conv.length - 1];
    const unread = conv.filter(m => m.to === my && !m.read).length;
    return `
      <div class="conv-item" onclick="openChat('${p}')">
        ${avatarHTML(p)}
        <div class="conv-meta">
          <div class="conv-name">${esc(displayNameOf(p))}</div>
          <div class="conv-sub">${last ? esc((last.from === my ? 'You: ' : '') + last.text.slice(0, 38)) : ''}</div>
        </div>
        ${unread ? `<span class="dot-badge">${unread}</span>` : ''}
      </div>
    `;
  }).join('');

  const adm = db.messages.filter(m => (m.from === my && m.to === 'admin') || (m.from === 'admin' && m.to === my));
  const admUnread = adm.filter(m => m.to === my && !m.read).length;

  document.getElementById('conv-view').innerHTML =
    `<div class="conv-item" onclick="openChat('admin')" style="border:1.5px dashed var(--line)">
      ${avatarHTML('admin')}
      <div class="conv-meta"><div class="conv-name">Admin Team</div><div class="conv-sub">Private support</div></div>
      ${admUnread ? `<span class="dot-badge">${admUnread}</span>` : ''}
    </div>` +
    (list || '<div class="empty">No conversations yet</div>');
  document.getElementById('conv-view').classList.remove('hidden');
  document.getElementById('chat-view').classList.add('hidden');
}

function openChat(partner) {
  state.chatWith = partner;
  document.getElementById('conv-view').classList.add('hidden');
  document.getElementById('chat-view').classList.remove('hidden');
  document.getElementById('chat-with').innerHTML = `
    <button class="icon-ghost" onclick="renderConversations()">←</button>
    ${avatarHTML(partner, 'small')}
    <div>
      <div class="chat-name">${esc(partner === 'admin' ? 'Admin Team' : displayNameOf(partner))}</div>
      <div class="chat-sub">${partner === 'admin' ? '🛡️ Moderators' : '@' + esc(partner)}</div>
    </div>
  `;
  db.messages.forEach(m => { if (m.to === state.user && m.from === partner) m.read = true; });
  apiSave(['messages']);
  renderMessages();
  refreshBadges();
}

function renderMessages() {
  const partner = state.chatWith;
  if (!partner) return;
  const box = document.getElementById('messages');
  const list = db.messages.filter(m =>
    (m.from === state.user && m.to === partner) || (m.from === partner && m.to === state.user)
  );
  box.innerHTML = list.map(m => `
    <div class="bubble ${m.from === state.user ? 'me' : 'them'}">
      ${esc(m.text)}<span class="bubble-time">${timeAgo(m.createdAt)}</span>
    </div>
  `).join('') || '<div class="empty">No messages yet</div>';
  box.scrollTop = box.scrollHeight;
}

function sendMessage() {
  if (db.settings.chatPaused) return toast('Chatting is paused by admin');
  if (!state.chatWith) return;
  if (db.users[state.user]?.muted) return toast('You are muted by admin');
  const input = document.getElementById('msg-input');
  const text = input.value.trim();
  if (!text) return;

  db.messages.push({ id: uid(), from: state.user, to: state.chatWith, text, createdAt: now(), read: false });
  apiSave(['messages']);
  input.value = '';
  if (state.chatWith !== 'admin') {
    addNotif(state.chatWith, { type: 'message', text: `New message from ${displayNameOf(state.user)}`, from: state.user });
  }
  renderMessages();
  refreshBadges();
}

function sendFriendRequest(targetUsername, keepModal) {
  const from = actorId();
  const target = String(targetUsername || '').trim().toLowerCase();
  if (!from) return toast('Login first');
  if (from === 'admin') return toast('Admin can message users directly');
  if (!target || target === from) return toast('Invalid username');
  if (!db.users[target]) return toast('User not found');

  const me = db.users[from];
  const them = db.users[target];
  if (!me.friends) me.friends = [];
  if (!them.friendRequests) them.friendRequests = [];

  if (me.friends.includes(target)) {
    if (keepModal) openUserProfile(target);
    return toast('Already friends');
  }
  if (them.friendRequests.includes(from)) {
    return acceptFriendRequest(target, keepModal);
  }
  if (!them.friendRequests.includes(from)) {
    them.friendRequests.push(from);
    addNotif(target, {
      type: 'friend_request',
      text: `👭 ${displayNameOf(from)} sent you a friend request`,
      from
    });
    apiSave(['users', 'notifs']);
    toast('Friend request sent to @' + target);
  }
  if (keepModal) openUserProfile(target);
  else closeModal();
  if (state.activeSection === 'friends') renderFriends();
}

function acceptFriendRequest(fromUser, keepModal) {
  const meId = actorId();
  if (!meId || !db.users[meId] || !db.users[fromUser]) return;
  const me = db.users[meId];
  const them = db.users[fromUser];

  if (!me.friends) me.friends = [];
  if (!them.friends) them.friends = [];
  if (!me.friends.includes(fromUser)) me.friends.push(fromUser);
  if (!them.friends.includes(meId)) them.friends.push(meId);

  me.friendRequests = (me.friendRequests || []).filter(u => u !== fromUser);
  them.friendRequests = (them.friendRequests || []).filter(u => u !== meId);

  addNotif(fromUser, {
    type: 'friend_accept',
    text: `✅ ${displayNameOf(meId)} accepted your friend request`,
    from: meId
  });
  apiSave(['users', 'notifs']);
  toast('You are now friends with @' + fromUser + ' 🌸');
  if (keepModal) openUserProfile(fromUser);
  else closeModal();
  if (state.activeSection === 'friends') renderFriends();
}

function rejectFriendRequest(fromUser, keepModal) {
  const meId = actorId();
  if (!meId || !db.users[meId]) return;
  const me = db.users[meId];
  me.friendRequests = (me.friendRequests || []).filter(u => u !== fromUser);
  apiSave(['users']);
  toast('Friend request rejected');
  if (keepModal) openUserProfile(fromUser);
  else closeModal();
  if (state.activeSection === 'friends') renderFriends();
}

function addFriend() {
  const input = document.getElementById('add-friend-input');
  if (!input) return;
  const name = input.value.trim().toLowerCase();
  if (!name) return toast('Enter a username');
  sendFriendRequest(name, false);
  input.value = '';
}

function renderFriends() {
  const meId = actorId();
  if (!meId || !db.users[meId]) return;
  const me = db.users[meId];
  const on = onlineUsers();
  const reqs = me.friendRequests || [];
  const sentReqs = Object.keys(db.users).filter(u =>
    u !== meId && (db.users[u].friendRequests || []).includes(meId)
  );

  const reqHTML = reqs.length ? `
    <div style="margin-bottom:14px">
      <div style="font-size:.8rem;font-weight:600;color:var(--deep);margin-bottom:8px">
        🔔 Incoming Friend Requests (${reqs.length})
      </div>
      ${reqs.map(u => `
        <div class="req-card">
          ${avatarHTML(u, 'small')}
          <div class="req-meta">
            <div class="req-name">${esc(displayNameOf(u))}</div>
            <div class="req-sub">@${esc(u)} • ${esc(db.users[u]?.location || 'Unknown')}</div>
          </div>
          <div class="req-actions">
            <button class="btn btn-xs btn-accept" onclick="acceptFriendRequest('${u}')">✅ ACCEPT REQUEST</button>
            <button class="btn btn-xs btn-reject" onclick="rejectFriendRequest('${u}')">❌ Reject</button>
          </div>
        </div>
      `).join('')}
    </div>` : '';

  const sentHTML = sentReqs.length ? `
    <div style="margin-bottom:14px">
      <div style="font-size:.8rem;font-weight:600;color:var(--muted);margin-bottom:8px">
        ⏳ Sent Requests (waiting for reply)
      </div>
      ${sentReqs.map(u => `
        <div class="conv-item" onclick="openUserProfile('${u}')">
          ${avatarHTML(u)}
          <div class="conv-meta">
            <div class="conv-name">${esc(displayNameOf(u))}</div>
            <div class="conv-sub">@${esc(u)} • Waiting for approval</div>
          </div>
          <button class="btn btn-ghost btn-xs" disabled>⏳ REQUEST SENT</button>
        </div>
      `).join('')}
    </div>` : '';

  const list = (me.friends || []).map(f => `
    <div class="conv-item">
      <div onclick="openUserProfile('${f}')" style="display:flex;gap:10px;align-items:center;flex:1;cursor:pointer">
        ${avatarHTML(f)}
        <div class="conv-meta">
          <div class="conv-name">${esc(displayNameOf(f))}</div>
          <div class="conv-sub">@${esc(f)} ${on.includes(f) ? '• 🟢 online' : ''}</div>
        </div>
      </div>
      <button class="btn btn-primary btn-xs" onclick="showSection('inbox');openChat('${f}')">Message</button>
    </div>
  `).join('');

  document.getElementById('friends-list').innerHTML =
    reqHTML + sentHTML +
    (list || '<div class="empty">No friends yet.<br>Search a username above and send a request 💗</div>');
}
function openUserProfile(username) {
  if (!username) return;
  const viewer = actorId();

  if (username === 'admin') {
    openModal(`
      <div class="prof-modal">
        ${avatarHTML('admin', 'big')}
        <div class="prof-modal-name">👑 Founder / Admin</div>
        <div class="prof-modal-handle">@admin • Official Support</div>
        <div class="prof-modal-bio">Tap below to message the admin team privately.</div>
        <div class="prof-modal-actions">
          <button class="btn btn-primary btn-sm" onclick="messageAdminFromProfile()">💬 Message Admin</button>
          <button class="btn btn-ghost btn-sm" onclick="closeModal()">Close</button>
        </div>
      </div>
    `);
    return;
  }

  const u = db.users[username];
  if (!u) return toast('User not found');
  const isMe = viewer === username;
  const viewerUser = db.users[viewer];
  const isFriend = !!(viewerUser?.friends?.includes(username));
  const sentByThem = !!(viewerUser?.friendRequests || []).includes(username);
  const sentByMe = !!(u.friendRequests || []).includes(viewer);

  let actions = '';
  if (isMe) {
    actions = `
      <button class="btn btn-primary btn-sm" onclick="closeModal();showSection('profile')">👤 My Profile</button>
      <button class="btn btn-ghost btn-sm" onclick="closeModal();openEditProfile()">✏️ Edit Profile</button>
    `;
  } else {
    let friendBtn = '';
    if (viewer === 'admin') {
      friendBtn = '';
    } else if (isFriend) {
      friendBtn = `<button class="btn btn-ghost btn-sm" disabled>✓ FRIENDS</button>`;
    } else if (sentByThem) {
      friendBtn = `
        <button class="btn btn-sm btn-accept" onclick="acceptFriendRequest('${username}', true)">✅ ACCEPT REQUEST</button>
        <button class="btn btn-sm btn-reject" onclick="rejectFriendRequest('${username}', true)">❌ Reject</button>
      `;
    } else if (sentByMe) {
      friendBtn = `<button class="btn btn-ghost btn-sm btn-sent" disabled>⏳ REQUEST SENT</button>`;
    } else {
      friendBtn = `<button class="btn btn-primary btn-sm" onclick="sendFriendRequest('${username}', true)">➕ ADD FRIEND</button>`;
    }
    actions = `
      ${friendBtn}
      <button class="btn btn-ghost btn-sm" onclick="messageFromProfile('${username}')">💬 Message</button>
      <button class="btn btn-ghost btn-sm" onclick="closeModal()">Close</button>
    `;
  }

  openModal(`
    <div class="prof-modal">
      ${avatarHTML(username, 'big')}
      <div class="prof-modal-name">
        ${esc(u.displayName || username)}
        ${u.nameVerified ? '<span class="chip">✓ real name</span>' : ''}
      </div>
      <div class="prof-modal-handle">@${esc(username)}</div>
      ${u.bio ? `<div class="prof-modal-bio">${esc(u.bio)}</div>` : ''}
      <div class="prof-modal-loc">📍 ${esc(u.location || 'Unknown')}</div>
      <div class="prof-modal-actions">${actions}</div>
    </div>
  `);
}

function messageFromProfile(username) {
  closeModal();
  if (state.admin) messageUser(username);
  else { showSection('inbox'); openChat(username); }
}

function messageAdminFromProfile() {
  closeModal();
  if (state.admin) { adminTab = 'support'; renderAdminPanel(); }
  else { showSection('inbox'); openChat('admin'); }
}

function renderProfile() {
  const me = db.users[state.user];
  if (!me) return;
  const posts = db.posts.filter(p => p.author === state.user && !p.hidden);
  document.getElementById('profile-avatar').innerHTML = avatarHTML(state.user, 'big');
  document.getElementById('profile-name').textContent = me.displayName || state.user;
  document.getElementById('profile-handle').textContent = '@' + state.user;
  document.getElementById('profile-bio').textContent = me.bio || '';
  document.getElementById('profile-location').textContent = me.location ? '📍 ' + me.location : '';
  document.getElementById('stat-posts').textContent = posts.length;
  document.getElementById('stat-friends').textContent = (me.friends || []).length;
}

function onProfileUpload(e) {
  const f = e.target.files[0];
  if (!f) return;
  compressImage(f, 1024 * 1024).then(url => {
    db.users[state.user].avatar = url;
    apiSave(['users']);
    renderProfile();
    renderHeaderAvatar();
    toast('Profile picture updated 🌸');
  }).catch(() => toast('Image error'));
  e.target.value = '';
}

function openEditProfile() {
  if (!state.user) return toast('Login to edit profile');
  const me = db.users[state.user];
  if (!me) return;

  openModal(`
    <h3>✏️ Edit Profile</h3>
    <p class="modal-sub">Update your details</p>
    <input type="text" id="edit-name" value="${esc(me.displayName || '')}" placeholder="Full Real Name *">
    <input type="text" id="edit-location" value="${esc(me.location || '')}" placeholder="City / Location *">
    <input type="text" id="edit-bio" value="${esc(me.bio || '')}" placeholder="Short bio (optional)">
    <input type="password" id="edit-pass" placeholder="New password (leave empty to keep)">
    <p class="pass-hint">If changing: 8+ chars, uppercase, lowercase, number, symbol</p>
    <div class="modal-actions">
      <button class="btn btn-ghost" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary" onclick="saveProfileEdits()">Save</button>
    </div>
  `);
}

function saveProfileEdits() {
  const me = db.users[state.user];
  if (!me) return;
  const name = document.getElementById('edit-name').value.trim();
  const loc = document.getElementById('edit-location').value.trim();
  const bio = document.getElementById('edit-bio').value.trim();
  const pass = document.getElementById('edit-pass').value;

  if (!isValidRealName(name)) return toast('Enter real full name (First & Last)');
  if (!loc) return toast('Location is required');
  if (pass && !isStrongPassword(pass)) {
    return toast('Password needs 8+ chars, uppercase, lowercase, number & symbol');
  }

  me.displayName = name;
  me.realName = name;
  me.location = loc;
  me.bio = bio;
  if (pass) me.password = pass;

  apiSave(['users']);
  closeModal();
  renderProfile();
  renderHeaderAvatar();
  toast('Profile updated 🌸');
}

function loadAnnouncement() {
  const b = document.getElementById('announcement-banner');
  if (!b) return;
  const s = db.settings;
  if (!s.announcement) {
    b.innerHTML = '';
    b.classList.add('hidden');
    b.classList.remove('attn');
    return;
  }
  const seen = state.user ? (db.users[state.user]?.lastAnnouncementAt || 0) : 0;
  const unread = state.user && (s.announcementAt || 0) > seen;
  const short = s.announcement.length > 85 ? s.announcement.slice(0, 85) + '…' : s.announcement;
  b.innerHTML = `<span>📢 ${esc(short)}</span>
    <button class="btn btn-xs btn-primary" onclick="event.stopPropagation();openAnnouncementModal()">${unread ? 'Read' : 'View'}</button>`;
  b.onclick = () => openAnnouncementModal();
  b.classList.remove('hidden');
  b.classList.toggle('attn', !!unread);
}

function openAnnouncementModal(textOverride, atOverride) {
  const text = textOverride || db.settings.announcement;
  if (!text) return;
  const at = atOverride || db.settings.announcementAt;
  openModal(`
    <h3>📢 Announcement from Admin</h3>
    <p class="modal-sub">${at ? timeAgo(at) : 'Important update'}</p>
    <div style="font-size:.95rem;line-height:1.7;white-space:pre-wrap;background:var(--cream);padding:14px;border-radius:14px;max-height:50vh;overflow-y:auto">${esc(text)}</div>
    <div class="modal-actions" style="margin-top:14px">
      <button class="btn btn-primary" onclick="markAnnouncementRead()">I've read it ✓</button>
    </div>
  `);
}

function markAnnouncementRead() {
  if (state.user && db.users[state.user]) {
    db.users[state.user].lastAnnouncementAt = db.settings.announcementAt || now();
    apiSave(['users']);
  }
  let changed = false;
  db.notifs.forEach(n => {
    if (n.user === state.user && n.type === 'announcement' && !n.read) {
      n.read = true;
      changed = true;
    }
  });
  if (changed) apiSave(['notifs']);
  refreshBadges();
  loadAnnouncement();
  closeModal();
  toast('Announcement marked as read');
}

function checkAnnouncementPopup() {
  if (!state.user || !db.users[state.user]) return;
  const s = db.settings;
  if (!s.announcement || !s.announcementAt) return;
  const seen = db.users[state.user].lastAnnouncementAt || 0;
  if (s.announcementAt <= seen) return;
  if (lastPopupAt === s.announcementAt) return;
  const backdropHidden = document.getElementById('modal-backdrop')?.classList.contains('hidden');
  if (!backdropHidden || isTyping()) return;
  lastPopupAt = s.announcementAt;
  openAnnouncementModal();
  toast('📢 New announcement from Admin');
}

function sendAnnouncementToAll() {
  const el = document.getElementById('announce-text');
  const text = el ? el.value.trim() : '';
  if (!text) return toast('Write something first');
  const at = now();
  db.settings.announcement = text;
  db.settings.announcementAt = at;
  db.settings.announcementBy = state.admin?.username || 'admin';

  Object.keys(db.users).forEach(u => {
    db.notifs.unshift({
      id: uid(), user: u, type: 'announcement',
      text: '📢 New announcement: ' + text.slice(0, 70) + (text.length > 70 ? '…' : ''),
      announcement: text, announcementAt: at,
      from: 'admin', read: false, createdAt: at
    });
  });
  apiSave(['settings', 'notifs']);
  loadAnnouncement();
  renderAdminTab();
  toast('Announcement sent to all users 📢');
}

function clearAnnouncement() {
  db.settings.announcement = '';
  db.settings.announcementAt = 0;
  apiSave(['settings']);
  loadAnnouncement();
  renderAdminTab();
  toast('Announcement cleared');
}

function openAdminPanel() {
  document.getElementById('app').classList.add('hidden');
  document.getElementById('auth-screen').classList.add('hidden');
  document.getElementById('admin-panel').classList.remove('hidden');
  renderAdminPanel();
}

function closeAdminPanel() {
  document.getElementById('admin-panel').classList.add('hidden');
  state.admin = null;
  if (state.user) {
    document.getElementById('app').classList.remove('hidden');
    showSection(state.activeSection || 'feed');
  } else {
    document.getElementById('auth-screen').classList.remove('hidden');
  }
}

function adminTabs() {
  const isSuper = state.admin?.type === 'super';
  const d = isSuper ? ALL_DUTIES : (db.users[state.admin?.username]?.duties || {});
  const unread = adminUnreadCount();
  const t = [
    { id: 'overview', label: '📊 Overview' },
    { id: 'live', label: '📱 Live Timeline' }
  ];
  if (isSuper || d.moderate_posts || d.moderate_comments || d.identity_reveal) t.push({ id: 'posts', label: '📝 Moderation' });
  if (isSuper || d.reply_inbox) t.push({ id: 'support', label: `💬 Inbox${unread ? ` (${unread})` : ''}` });
  if (isSuper || d.announcements || d.pause_chat) t.push({ id: 'broadcast', label: '📢 Broadcast' });
  if (isSuper || d.view_stats || d.warn_user || d.ban_user || d.mute_user) t.push({ id: 'users', label: '👭 Users' });
  if (isSuper) t.push({ id: 'admins', label: '🛡️ Admins' });
  if (isSuper) t.push({ id: 'settings', label: '⚙️ Settings' });
  return t;
}

function renderAdminPanel() {
  if (!state.admin) return;
  const tabs = adminTabs();
  if (!tabs.find(x => x.id === adminTab)) adminTab = 'overview';
  const isSuper = state.admin.type === 'super';

  document.getElementById('admin-panel').innerHTML = `
    <div class="panel-top">
      <div>
        <div class="panel-title">${isSuper ? '👑 Founder Panel' : '🛡️ Admin Panel'}</div>
        <div class="panel-user">${isSuper ? 'Super Admin' : esc(state.admin.username)}</div>
      </div>
      <button class="btn btn-sm" style="background:#3d2344;border:1px solid #56335f;color:#f3e6f5" onclick="closeAdminPanel()">Exit</button>
    </div>
    <div class="panel-tabs">
      ${tabs.map(t => `<button class="ptab ${t.id === adminTab ? 'active' : ''}" onclick="adminTab='${t.id}';renderAdminPanel()">${t.label}</button>`).join('')}
    </div>
    <div class="panel-body" id="panel-body"></div>
  `;
  renderAdminTab();
}

function renderAdminTab() {
  if (!state.admin) return;
  if (state.admin.type === 'admin') {
    const u = db.users[state.admin.username];
    if (!u || u.role !== 'admin') { closeAdminPanel(); return toast('Admin access revoked'); }
  }
  const el = document.getElementById('panel-body');
  if (!el) return;
  if (adminTab === 'overview') el.innerHTML = tabOverview();
  else if (adminTab === 'live') el.innerHTML = tabLive();
  else if (adminTab === 'users') el.innerHTML = tabUsers();
  else if (adminTab === 'admins') el.innerHTML = tabAdmins();
  else if (adminTab === 'posts') el.innerHTML = tabModeration();
  else if (adminTab === 'support') el.innerHTML = tabSupport();
  else if (adminTab === 'broadcast') el.innerHTML = tabBroadcast();
  else if (adminTab === 'settings') el.innerHTML = tabSettings();
}

function tabOverview() {
  const on = onlineUsers();
  const unread = adminUnreadCount();
  const locCount = {};
  Object.values(db.users).forEach(u => {
    const loc = (u.location || 'Unknown').trim() || 'Unknown';
    locCount[loc] = (locCount[loc] || 0) + 1;
  });
  const locRows = Object.entries(locCount)
    .sort((a, b) => b[1] - a[1])
    .map(([loc, n]) => `
      <div class="online-row">
        <div><div class="online-name">📍 ${esc(loc)}</div></div>
        <span class="online-pill">${n} user${n === 1 ? '' : 's'}</span>
      </div>
    `).join('') || '<div class="empty">No location data yet</div>';

  return `
    <div class="adm-card" style="${unread ? 'border-color:#ff4d8d' : ''}">
      <h3>💬 Direct Admin Inbox</h3>
      <div class="adm-row">
        <span>Unread messages from users</span>
        <span class="chip ${unread ? 'alt' : ''}">${unread} unread</span>
      </div>
      ${unread ? `<div class="adm-actions"><button class="btn btn-xs btn-primary" onclick="adminTab='support';renderAdminPanel()">Open Inbox (${unread})</button></div>` : ''}
    </div>

    <div class="adm-card">
      <h3>Platform snapshot</h3>
      <div class="stats-grid">
        <div class="stat"><b>${Object.keys(db.users).length}</b><span>Users</span></div>
        <div class="stat"><b>${db.posts.filter(p => !p.hidden).length}</b><span>Posts</span></div>
        <div class="stat"><b>${on.length}</b><span>Online</span></div>
      </div>
    </div>

    <div class="adm-card">
      <h3>Location stats (all registered users)</h3>
      ${locRows}
    </div>

    <div class="adm-card">
      <h3>Chat status</h3>
      <div class="adm-row">
        <span>Chatting is</span>
        <span class="chip ${db.settings.chatPaused ? 'alt' : ''}">${db.settings.chatPaused ? 'PAUSED' : 'ACTIVE'}</span>
      </div>
    </div>
  `;
}

function tabLive() {
  const posts = db.posts.filter(p => !p.hidden);
  const unread = adminUnreadCount();
  return `
    <div class="adm-card">
      <h3>👑 Post as Founder / Admin</h3>
      <textarea id="admin-post-text" placeholder="Write a post for the timeline..."></textarea>
      <div class="adm-actions">
        <button class="btn btn-xs btn-primary" onclick="createAdminPost()">Post to Timeline</button>
      </div>
    </div>

    <div class="adm-card">
      <h3>💬 Direct Admin Messages ${unread ? `<span class="chip alt">${unread} new</span>` : ''}</h3>
      <div class="adm-actions">
        <button class="btn btn-xs btn-primary" onclick="adminTab='support';renderAdminPanel()">Open Admin Inbox</button>
      </div>
    </div>

    <div class="adm-card">
      <h3>Timeline (${posts.length}) — interact live</h3>
      <div id="admin-live-feed">
        ${posts.length ? posts.map(renderPost).join('') : '<div class="empty">No posts yet</div>'}
      </div>
    </div>
  `;
}

function createAdminPost() {
  const el = document.getElementById('admin-post-text');
  const text = el ? el.value.trim() : '';
  if (!text) return toast('Write something first');
  db.posts.unshift({
    id: uid(), author: 'admin', anonymous: false, text,
    images: [], createdAt: now(), likes: [], comments: [], hidden: false
  });
  apiSave(['posts']);
  toast('Posted to timeline as Founder/Admin 👑');
  renderAdminTab();
}

function tabUsers() {
  const isSuper = state.admin.type === 'super';
  const d = isSuper ? ALL_DUTIES : (db.users[state.admin.username]?.duties || {});
  const on = onlineUsers();

  return Object.keys(db.users).map(u => {
    const user = db.users[u];
    return `
      <div class="adm-card">
        <div class="adm-row">
          <div style="display:flex;gap:10px;align-items:center">
            ${avatarHTML(u, 'small')}
            <div>
              <div style="font-weight:600;color:#ffb0cd">
                ${esc(user.displayName || u)}
                ${user.role === 'admin' ? '<span class="chip alt">admin</span>' : ''}
                ${user.banned ? '<span class="chip muted">banned</span>' : ''}
                ${user.muted ? '<span class="chip muted">muted</span>' : ''}
              </div>
              <div class="adm-time">@${esc(u)} • ${esc(user.location || 'Unknown')} ${on.includes(u) ? '• 🟢' : ''}</div>
            </div>
          </div>
        </div>
        <div class="adm-actions">
          ${isSuper ? `<button class="btn btn-xs" onclick="promoteUser('${u}')">${user.role === 'admin' ? 'Demote' : 'Promote to admin'}</button>` : ''}
          ${(isSuper || d.warn_user) ? `<button class="btn btn-xs" onclick="warnUser('${u}')">Warn</button>` : ''}
          ${(isSuper || d.ban_user) ? `<button class="btn btn-xs" onclick="toggleBan('${u}')">${user.banned ? 'Unban' : 'Ban'}</button>` : ''}
          ${(isSuper || d.mute_user) ? `<button class="btn btn-xs" onclick="toggleMute('${u}')">${user.muted ? 'Unmute' : 'Mute'}</button>` : ''}
          ${(isSuper || d.reply_inbox) ? `<button class="btn btn-xs" onclick="messageUser('${u}')">Message</button>` : ''}
          ${isSuper ? `<button class="btn btn-xs btn-danger" onclick="deleteAccount('${u}')">Delete</button>` : ''}
        </div>
      </div>
    `;
  }).join('');
}

function promoteUser(u) {
  if (state.admin?.type !== 'super') return toast('Super Admin only');
  const user = db.users[u];
  if (!user) return;
  if (user.role === 'admin') {
    user.role = 'user'; user.duties = {};
    toast(u + ' demoted');
  } else {
    user.role = 'admin';
    user.duties = { moderate_posts: true, moderate_comments: true, reply_inbox: true, view_stats: true };
    toast(u + ' promoted to admin 🛡️');
  }
  apiSave(['users']);
  renderAdminPanel();
}

function toggleBan(u) {
  db.users[u].banned = !db.users[u].banned;
  apiSave(['users']);
  renderAdminTab();
  toast(db.users[u].banned ? u + ' banned' : u + ' unbanned');
}

function toggleMute(u) {
  db.users[u].muted = !db.users[u].muted;
  apiSave(['users']);
  renderAdminTab();
  toast(db.users[u].muted ? u + ' muted' : u + ' unmuted');
}

function warnUser(u) {
  openModal(`
    <h3>⚠️ Warn ${esc(u)}</h3>
    <textarea id="warn-text" placeholder="Warning message..."></textarea>
    <div class="modal-actions">
      <button class="btn btn-ghost" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary" onclick="sendWarning('${u}')">Send</button>
    </div>
  `);
}

function sendWarning(u) {
  const el = document.getElementById('warn-text');
  const text = el ? el.value.trim() : '';
  if (!text) return toast('Write a warning first');
  addNotif(u, { type: 'warning', text: '⚠️ Admin warning: ' + text, from: 'admin' });
  closeModal();
  toast('Warning sent to ' + u);
}

function deleteAccount(u) {
  if (state.admin?.type !== 'super') return toast('Super Admin only');
  delete db.users[u];
  Object.values(db.users).forEach(x => x.friends = (x.friends || []).filter(f => f !== u));
  apiSave(['users']);
  renderAdminPanel();
  toast('Account deleted');
}

function messageUser(u) {
  openModal(`
    <h3>Message ${esc(u)}</h3>
    <textarea id="dm-text" placeholder="Write a direct message..."></textarea>
    <div class="modal-actions">
      <button class="btn btn-ghost" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary" onclick="sendAdminDM('${u}')">Send</button>
    </div>
  `);
}

function sendAdminDM(u) {
  const el = document.getElementById('dm-text');
  const text = el ? el.value.trim() : '';
  if (!text) return;
  db.messages.push({ id: uid(), from: 'admin', to: u, text, createdAt: now(), read: false });
  apiSave(['messages']);
  addNotif(u, { type: 'admin_message', text: 'New message from the admin team', from: 'admin' });
  closeModal();
  renderAdminPanel();
  toast('Sent to ' + u);
}

function tabAdmins() {
  const admins = Object.keys(db.users).filter(u => db.users[u].role === 'admin');
  if (!admins.length) return '<div class="adm-card"><h3>No admins yet</h3><p class="adm-text">Promote a user in the Users tab.</p></div>';
  const dutyKeys = Object.keys(ALL_DUTIES);

  return admins.map(u => `
    <div class="adm-card">
      <div class="adm-row">
        <div style="display:flex;gap:10px;align-items:center">
          ${avatarHTML(u, 'small')}
          <div>
            <div style="font-weight:600;color:#ffb0cd">${esc(db.users[u].displayName || u)}</div>
            <div class="adm-time">@${esc(u)}</div>
          </div>
        </div>
        <button class="btn btn-xs btn-danger" onclick="promoteUser('${u}')">Remove admin</button>
      </div>
      <div style="margin-top:10px">
        ${dutyKeys.map(k => `
          <label class="duty">
            <input type="checkbox" ${db.users[u].duties?.[k] ? 'checked' : ''}
              onchange="db.users['${u}'].duties=db.users['${u}'].duties||{};db.users['${u}'].duties['${k}']=this.checked;apiSave(['users'])">
            <span>${ALL_DUTIES[k]}</span>
          </label>
        `).join('')}
      </div>
    </div>
  `).join('');
}

function tabModeration() {
  if (!db.posts.length) return '<div class="adm-card"><h3>No posts yet</h3></div>';
  const isSuper = state.admin.type === 'super';
  const d = isSuper ? ALL_DUTIES : (db.users[state.admin.username]?.duties || {});
  const reveal = isSuper || d.identity_reveal;

  return db.posts.map(p => `
    <div class="adm-card">
      <div class="adm-row">
        <div style="display:flex;gap:10px;align-items:center">
          ${avatarHTML(p.author, 'small')}
          <div>
            <div style="font-weight:600;color:#ffb0cd">
              ${p.anonymous ? 'Anonymous' : esc(displayNameOf(p.author))}
              ${p.hidden ? '<span class="chip muted">hidden</span>' : ''}
            </div>
            <div class="adm-time">${timeAgo(p.createdAt)}</div>
          </div>
        </div>
        ${reveal && p.anonymous ? `<span class="chip">real: @${esc(p.author)}</span>` : ''}
      </div>
      ${p.text ? `<div class="adm-text">${esc(p.text)}</div>` : ''}
      <div class="adm-actions">
        <button class="btn btn-xs" onclick="const x=db.posts.find(z=>z.id==='${p.id}');x.hidden=!x.hidden;apiSave(['posts']);renderAdminTab()">${p.hidden ? 'Unhide' : 'Hide'}</button>
        <button class="btn btn-xs btn-danger" onclick="deletePost('${p.id}')">Delete</button>
        ${reveal ? `<button class="btn btn-xs" onclick="messageUser('${p.author}')">Message author</button>` : ''}
      </div>
    </div>
  `).join('');
}

function tabSupport() {
  const msgs = db.messages.filter(m => m.to === 'admin' || m.from === 'admin');
  if (!msgs.length) return '<div class="adm-card"><h3>Admin inbox</h3><div class="empty">No messages yet</div></div>';

  const threads = {};
  msgs.forEach(m => {
    const k = m.from === 'admin' ? m.to : m.from;
    if (!threads[k]) threads[k] = [];
    threads[k].push(m);
  });

  const userKeys = Object.keys(threads).sort((a, b) => {
    const ta = threads[a][threads[a].length - 1].createdAt || 0;
    const tb = threads[b][threads[b].length - 1].createdAt || 0;
    return tb - ta;
  });

  return userKeys.map(u => {
    const list = threads[u].sort((a, b) => a.createdAt - b.createdAt);
    const unread = list.filter(m => m.to === 'admin' && !m.read).length;
    return `
      <div class="adm-card" style="${unread ? 'border-color:#ff4d8d' : ''}">
        <div class="adm-row">
          <div style="display:flex;gap:10px;align-items:center">
            ${avatarHTML(u, 'small')}
            <div>
              <div style="font-weight:600;color:#ffb0cd">
                ${esc(displayNameOf(u))}
                ${unread ? `<span class="chip alt">${unread} new</span>` : ''}
              </div>
              <div class="adm-time">@${esc(u)} • ${esc(db.users[u]?.location || 'Unknown')}</div>
            </div>
          </div>
          ${unread ? `<button class="btn btn-xs" onclick="markThreadRead('${u}')">Mark read</button>` : ''}
        </div>
        <div class="adm-comments">
          ${list.map(m => `
            <div class="adm-comment" style="${m.to === 'admin' && !m.read ? 'border-left:3px solid #ff4d8d;background:#3a1e42' : (m.from === 'admin' ? 'background:#3d2344' : '')}">
              <strong>${m.from === 'admin' ? 'Admin' : esc(displayNameOf(m.from))}</strong>
              <span class="adm-text">${esc(m.text)}</span>
              <span class="adm-time">${timeAgo(m.createdAt)}</span>
            </div>
          `).join('')}
        </div>
        <div class="adm-actions">
          <input type="text" id="reply-${u}" placeholder="Reply to @${esc(u)}..." style="flex:1;min-width:140px">
          <button class="btn btn-xs btn-primary" onclick="replyAdmin('${u}')">Reply</button>
        </div>
      </div>
    `;
  }).join('');
}

function markThreadRead(u) {
  db.messages.forEach(m => { if (m.from === u && m.to === 'admin') m.read = true; });
  apiSave(['messages']);
  renderAdminPanel();
  toast('Marked as read');
}

function replyAdmin(u) {
  const el = document.getElementById('reply-' + u);
  const text = el ? el.value.trim() : '';
  if (!text) return;
  db.messages.push({ id: uid(), from: 'admin', to: u, text, createdAt: now(), read: false });
  db.messages.forEach(m => { if (m.from === u && m.to === 'admin') m.read = true; });
  apiSave(['messages']);
  addNotif(u, { type: 'admin_message', text: 'New message from the admin team', from: 'admin' });
  renderAdminPanel();
  toast('Reply sent');
}

function tabBroadcast() {
  const s = db.settings;
  const isSuper = state.admin.type === 'super';
  const d = isSuper ? ALL_DUTIES : (db.users[state.admin.username]?.duties || {});
  return `
    ${(isSuper || d.announcements) ? `
      <div class="adm-card">
        <h3>📢 Announcement (sends real-time to all users)</h3>
        <textarea id="announce-text" placeholder="Write announcement...">${esc(s.announcement || '')}</textarea>
        <div class="adm-actions">
          <button class="btn btn-xs btn-primary" onclick="sendAnnouncementToAll()">Send to all users</button>
          <button class="btn btn-xs btn-danger" onclick="clearAnnouncement()">Clear</button>
        </div>
        ${s.announcementAt ? `<div class="adm-time" style="margin-top:8px">Last sent: ${timeAgo(s.announcementAt)}</div>` : ''}
      </div>` : ''}
    ${(isSuper || d.pause_chat) ? `
      <div class="adm-card">
        <h3>🛑 Chat Control</h3>
        <div class="adm-row">
          <span>Pause all chatting</span>
          <button class="btn btn-xs btn-primary" onclick="db.settings.chatPaused=!db.settings.chatPaused;apiSave(['settings']);renderAdminTab()">
            ${s.chatPaused ? 'Resume' : 'Pause'}
          </button>
        </div>
      </div>` : ''}
  `;
}

function tabSettings() {
  const s = db.settings;
  return `
    <div class="adm-card">
      <h3>🔐 Founder Credentials</h3>
      <input type="text" id="set-su" value="${esc(s.superUser)}">
      <input type="password" id="set-sp" value="${esc(s.superPass)}">
      <div class="adm-actions">
        <button class="btn btn-xs btn-primary" onclick="db.settings.superUser=document.getElementById('set-su').value.trim();db.settings.superPass=document.getElementById('set-sp').value;apiSave(['settings']);toast('Saved')">Save</button>
      </div>
    </div>
    <div class="adm-card">
      <h3>🛡️ Master Admin Password</h3>
      <input type="password" id="set-ap" value="${esc(s.adminPass)}">
      <div class="adm-actions">
        <button class="btn btn-xs btn-primary" onclick="db.settings.adminPass=document.getElementById('set-ap').value;apiSave(['settings']);toast('Saved')">Save</button>
      </div>
    </div>
    <div class="adm-card">
      <h3>⚙️ Platform</h3>
      <label class="adm-time">Max photos per post</label>
      <input type="number" id="set-mi" min="1" max="4" value="${s.maxImages}">
      <label class="adm-time">Compression MB</label>
      <input type="number" id="set-mb" min="0.2" max="5" step="0.1" value="${s.maxImageMB}">
      <div class="adm-actions">
        <button class="btn btn-xs btn-primary" onclick="db.settings.maxImages=+document.getElementById('set-mi').value||2;db.settings.maxImageMB=+document.getElementById('set-mb').value||1;apiSave(['settings']);toast('Saved')">Save</button>
      </div>
    </div>
  `;
}

function isTypingIn(containerId) {
  const ae = document.activeElement;
  if (!ae) return false;
  const isField = ae.tagName === 'TEXTAREA' ||
    (ae.tagName === 'INPUT' && !['checkbox', 'radio', 'file', 'button'].includes(ae.type));
  if (!isField) return false;
  if (String(ae.value || '').trim().length === 0) return false;
  const cont = document.getElementById(containerId);
  return !!(cont && cont.contains(ae));
}

async function pollTick() {
  if (!state.user && !state.admin) return;

  const prevAdminUnread = adminUnreadCount();
  await apiLoad();
  refreshBadges();
  loadAnnouncement();

  const newAdminUnread = adminUnreadCount();
  if (state.admin && newAdminUnread > prevAdminUnread) {
    const latest = db.messages.filter(m => m.to === 'admin' && !m.read).slice(-1)[0];
    toast('💬 New admin message' + (latest ? ' from @' + latest.from : ''));
  }

  checkAnnouncementPopup();

  const snap = JSON.stringify(db.posts) + JSON.stringify(db.messages) +
    JSON.stringify(db.notifs) + JSON.stringify(db.settings) +
    JSON.stringify(db.presence) + JSON.stringify(db.users);
  if (snap === lastSnap) return;
  lastSnap = snap;

  if (state.user) {
    if (state.activeSection === 'feed' && !isTypingIn('posts-container')) renderFeed();
    if (state.activeSection === 'inbox') {
      if (state.chatWith) renderMessages();
      else renderConversations();
    }
   if (state.activeSection === 'friends' && !isTypingIn('friends')) renderFriends();
   if (state.activeSection === 'profile') renderProfile();
  }

  const panel = document.getElementById('admin-panel');
  if (state.admin && panel && !panel.classList.contains('hidden') && !isTypingIn('panel-body')) {
    renderAdminPanel();
  }
}
function boot() {
  ['logo-auth', 'logo-main'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('click', onLogoTap);
    el.addEventListener('touchend', e => { e.preventDefault(); onLogoTap(e); }, { passive: false });
  });

  document.getElementById('theme-btn')?.addEventListener('click', toggleTheme);
  document.getElementById('lock-btn')?.addEventListener('click', openAdminLogin);
  document.getElementById('bell-btn')?.addEventListener('click', openNotifications);
  document.getElementById('online-btn')?.addEventListener('click', showOnline);
  document.getElementById('post-images')?.addEventListener('change', onPostImages);
  document.getElementById('profile-upload')?.addEventListener('change', onProfileUpload);
  document.getElementById('add-friend-input')?.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); addFriend(); }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

  apiLoad().then(() => {
    const saved = getSession();
    if (saved && db.users[saved] && !db.users[saved].banned) {
      state.user = saved;
      enterApp();
    } else if (saved) {
      setTimeout(async () => {
        await apiLoad();
        if (db.users[saved] && !db.users[saved].banned) {
          state.user = saved;
          enterApp();
        } else {
          if (state.online) clearSession();
          refreshBadges();
        }
      }, 1200);
    } else {
      refreshBadges();
    }
    setInterval(pollTick, 1000);
    setInterval(() => { if (state.user) beat(); }, 15000);
  });
}

boot();