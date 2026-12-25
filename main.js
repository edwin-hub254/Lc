const DEFAULTS = {
  superUser: 'admin@lc.com',
  superPass: 'Edwin@1990',
  adminPass: 'ladiesadmin',
  chatPaused: false,
  announcement: '',
  announcementAt: 0,
  maxImageMB: 1,
  maxImages: 2,
  maxVideoMB: 5,
  maxVideos: 1,
  maxVideoSec: 60,
  telegramToken: '',
  telegramChatId: '',
  theme: 'light',
  traffic: { day: '', views: 0, interactions: 0 }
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

let pendingImages = [];
let pendingVideos = [];
let adminTab = 'dash';
let commentDrafts = {};
let lastSnap = '';
let lastFeedSnap = '';
let lastPopupAt = 0;
let pendingSaveKeys = new Set();
let dirtyKeys = new Set();
let saveTimer = null;
let retryTimer = null;
let trafficTimer = null;
let peopleFilter = '';
let polling = false;
function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
function now() { return Date.now(); }

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

function timeAgo(ts) {
  const diff = Math.floor((Date.now() - (ts || 0)) / 1000);
  if (diff < 5) return 'just now';
  if (diff < 60) return diff + 's ago';
  const m = Math.floor(diff / 60);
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
  toastT = setTimeout(() => t.classList.add('hidden'), 2400);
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
      <img src="${src}" alt="Photo"
        style="width:100%;max-height:76vh;object-fit:contain;border-radius:14px;display:block;margin:0 auto">
      <div class="modal-actions" style="margin-top:12px">
        <button class="btn btn-ghost" onclick="closeModal()">Close</button>
      </div>
    </div>
  `);
  document.getElementById('modal-box').classList.add('img-modal');
}

function injectAdminCSS() {
  if (document.getElementById('lc-admin-compact-css')) return;
  const st = document.createElement('style');
  st.id = 'lc-admin-compact-css';
  st.textContent = `
    .fb-composer{display:flex;align-items:center;gap:10px;background:var(--card);border:1px solid var(--line);border-radius:20px;padding:12px 14px;margin-bottom:16px;box-shadow:var(--shadow-sm);cursor:pointer}
    .fb-composer-prompt{flex:1;background:var(--cream);border-radius:20px;padding:11px 15px;color:var(--muted);font-size:.88rem}
    .post-share-btn{margin-left:auto}
    .profile-posts{margin-top:18px;display:flex;flex-direction:column;gap:12px}
    .dash-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:8px;margin-bottom:10px}
    .stat-tile{background:#26152b;border:1px solid #452a4d;border-radius:12px;padding:10px 12px}
    .stat-tile b{display:block;font-size:1.25rem;color:#ffb0cd;line-height:1.1}
    .stat-tile span{font-size:.7rem;color:#b78fc4}
    .traffic-line{font-size:.78rem;color:#d4b8e0;background:#26152b;padding:8px 12px;border-radius:10px;margin-bottom:10px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px}
    .mini-online{max-height:170px;overflow-y:auto;display:flex;flex-direction:column;gap:6px}
    .mini-row{display:flex;align-items:center;gap:8px;background:#26152b;padding:6px 10px;border-radius:10px;font-size:.78rem}
    .mini-row .loc{font-size:.68rem;color:#b78fc4;margin-left:auto}
    .mini-dot{width:8px;height:8px;border-radius:50%;background:#22c55e;flex:none}
    .loc-chips{display:flex;flex-wrap:wrap;gap:6px}
    .loc-chip{background:#3d2344;border:1px solid #56335f;color:#f3e6f5;font-size:.72rem;padding:4px 9px;border-radius:20px}
    .people-row{display:flex;flex-wrap:wrap;align-items:center;gap:8px;background:#26152b;border:1px solid #452a4d;border-radius:12px;padding:9px 10px;margin-bottom:7px}
    .people-info{flex:1;min-width:150px}
    .people-name{font-weight:600;font-size:.84rem;color:#ffb0cd}
    .people-sub{font-size:.7rem;color:#9a76a8}
    .duties-box{margin-top:6px;width:100%;background:#1f1025;border-radius:10px;padding:8px 10px;font-size:.74rem}
    .duties-grid{display:grid;grid-template-columns:repeat(2,1fr);gap:4px 10px;margin-top:6px}
    .duties-grid label{display:flex;align-items:center;gap:6px;color:#e6d2ec;font-size:.72rem}
    .thread-box{background:#26152b;border-radius:12px;padding:10px;margin-bottom:8px}
    .mod-post{background:#26152b;border-radius:12px;padding:10px;margin-bottom:8px;font-size:.8rem}
    .adm-compact-actions{display:flex;gap:5px;flex-wrap:wrap;margin-top:6px}
    .adm-compact-actions .btn{padding:4px 9px;font-size:.7rem;border-radius:9px;background:#3d2344;border:1px solid #56335f;color:#f3e6f5}
    .adm-compact-actions .btn-primary{background:linear-gradient(135deg,#ff4d8d,#c9184a);border-color:transparent;color:#fff}
    .adm-compact-actions .btn-danger{background:#4a1c26;border-color:#7a2b3a;color:#ff9daa}
  `;
  document.head.appendChild(st);
}
function setCookie(name, value, days) {
  const secure = location.protocol === 'https:' ? '; Secure' : '';
  const exp = days ? '; max-age=' + (days * 86400) : '; max-age=0';
  document.cookie = name + '=' + encodeURIComponent(value || '') + '; path=/' + exp + '; SameSite=Lax' + secure;
}
function readCookie(name) {
  const m = document.cookie.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? decodeURIComponent(m[1]) : null;
}
function saveSession(username) {
  if (!username) return;
  try { localStorage.setItem('lc_session_user', username); } catch (e) {}
  try { sessionStorage.setItem('lc_session_user', username); } catch (e) {}
  setCookie('lc_session_user', username, 30);
}
function getSession() {
  let u = null;
  try { u = localStorage.getItem('lc_session_user'); } catch (e) {}
  if (!u) { try { u = sessionStorage.getItem('lc_session_user'); } catch (e) {} }
  if (!u) u = readCookie('lc_session_user');
  return u || null;
}
function clearSession() {
  try { localStorage.removeItem('lc_session_user'); } catch (e) {}
  try { sessionStorage.removeItem('lc_session_user'); } catch (e) {}
  setCookie('lc_session_user', '', 0);
}
function saveAdminSession(admin) {
  if (!admin) return;
  const val = JSON.stringify(admin);
  try { localStorage.setItem('lc_session_admin', val); } catch (e) {}
  try { sessionStorage.setItem('lc_session_admin', val); } catch (e) {}
  setCookie('lc_session_admin', val, 7);
}
function getAdminSession() {
  let raw = null;
  try { raw = localStorage.getItem('lc_session_admin'); } catch (e) {}
  if (!raw) { try { raw = sessionStorage.getItem('lc_session_admin'); } catch (e) {} }
  if (!raw) raw = readCookie('lc_session_admin');
  if (!raw) return null;
  try { return JSON.parse(raw); } catch (e) { return null; }
}
function clearAdminSession() {
  try { localStorage.removeItem('lc_session_admin'); } catch (e) {}
  try { sessionStorage.removeItem('lc_session_admin'); } catch (e) {}
  setCookie('lc_session_admin', '', 0);
}
function cacheUsers() {
  try { localStorage.setItem('lc_cache_users', JSON.stringify(db.users || {})); } catch (e) {}
}
function getCachedUsers() {
  try {
    const raw = localStorage.getItem('lc_cache_users');
    return raw ? JSON.parse(raw) : {};
  } catch (e) { return {}; }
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

async function apiLoad() {
  const cachedUsers = getCachedUsers();
  if (Object.keys(db.users || {}).length === 0 && Object.keys(cachedUsers).length) {
    db.users = cachedUsers;
  }

  try {
    const r = await fetch('/api/state', {
      headers: { 'Accept': 'application/json' },
      cache: 'no-store'
    });
    const ct = r.headers.get('content-type') || '';
    if (!r.ok || !ct.includes('application/json')) {
      state.online = false;
      return;
    }

    const d = await r.json();
    if (d.users && !dirtyKeys.has('users')) {
      db.users = d.users;
      cacheUsers();
    }
    if (d.posts && !dirtyKeys.has('posts')) db.posts = Array.isArray(d.posts) ? d.posts : [];
    if (d.messages && !dirtyKeys.has('messages')) db.messages = Array.isArray(d.messages) ? d.messages : [];
    if (d.notifs && !dirtyKeys.has('notifs')) db.notifs = Array.isArray(d.notifs) ? d.notifs : [];
    if (d.settings && !dirtyKeys.has('settings')) {
      db.settings = Object.assign({}, DEFAULTS, d.settings, {
        traffic: Object.assign({ day: '', views: 0, interactions: 0 }, d.settings.traffic || {})
      });
    }
    if (d.presence && typeof d.presence === 'object') {
      Object.keys(d.presence).forEach(u => {
        if (!db.presence[u] || d.presence[u] > db.presence[u]) db.presence[u] = d.presence[u];
      });
    }
    state.online = true;
  } catch (e) {
    state.online = false;
  }
  applyTheme(db.settings.theme || 'light');
}

async function flushSave() {
  clearTimeout(saveTimer);
  clearTimeout(retryTimer);
  if (!pendingSaveKeys.size) return;

  const keys = Array.from(pendingSaveKeys);
  pendingSaveKeys.clear();
  const payload = {};
  keys.forEach(k => payload[k] = db[k]);

  try {
    const r = await fetch('/api/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(payload)
    });
    const ct = r.headers.get('content-type') || '';
    if (!r.ok || !ct.includes('application/json')) {
      keys.forEach(k => { pendingSaveKeys.add(k); dirtyKeys.add(k); });
      retryTimer = setTimeout(flushSave, 3500);
      return;
    }
    const data = await r.json().catch(() => ({}));
    if (!data.ok) {
      keys.forEach(k => { pendingSaveKeys.add(k); dirtyKeys.add(k); });
      retryTimer = setTimeout(flushSave, 3500);
      return;
    }
    if (keys.includes('users')) cacheUsers();
    keys.forEach(k => { if (!pendingSaveKeys.has(k)) dirtyKeys.delete(k); });
  } catch (e) {
    keys.forEach(k => { pendingSaveKeys.add(k); dirtyKeys.add(k); });
    retryTimer = setTimeout(flushSave, 3500);
  }
}

function apiSave(keys, immediate) {
  (keys || ['users', 'posts', 'messages', 'notifs', 'settings']).forEach(k => {
    pendingSaveKeys.add(k);
    dirtyKeys.add(k);
  });
  if (immediate) flushSave();
  else {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(flushSave, 60);
  }
}
function todayKey() {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function trackTraffic(type) {
  const t = Object.assign({ day: todayKey(), views: 0, interactions: 0 }, db.settings.traffic || {});
  if (t.day !== todayKey()) { t.day = todayKey(); t.views = 0; t.interactions = 0; }
  if (type === 'view') t.views = (t.views || 0) + 1;
  else t.interactions = (t.interactions || 0) + 1;
  db.settings.traffic = t;
  if (!trafficTimer) {
    trafficTimer = setTimeout(() => { trafficTimer = null; apiSave(['settings']); }, 1800);
  }
}

function onlineUsers() {
  const cutoff = now() - 45000;
  const list = [];
  if (state.admin && db.presence['admin'] && db.presence['admin'] > cutoff) list.push('admin');
  Object.keys(db.presence || {}).forEach(u => {
    if (u === 'admin') return;
    if (db.presence[u] > cutoff && db.users[u] && !db.users[u].banned) list.push(u);
  });
  return list;
}

function activeTodayCount() {
  const start = new Date(); start.setHours(0, 0, 0, 0);
  return Object.values(db.users).filter(u => (u.lastActive || 0) >= start.getTime()).length;
}

function adminUnreadCount() {
  if (!Array.isArray(db.messages)) return 0;
  return db.messages.filter(m => m.to === 'admin' && !m.read).length;
}

function refreshBadges() {
  const oc = document.getElementById('online-count');
  if (oc) oc.textContent = onlineUsers().length;

  const nb = state.user ? db.notifs.filter(n => n.user === state.user && !n.read).length : 0;
  const bell = document.getElementById('notif-badge');
  if (bell) { bell.textContent = nb; bell.classList.toggle('hidden', nb === 0); }

  const mb = state.user ? db.messages.filter(m => m.to === state.user && !m.read).length : 0;
  const cb = document.getElementById('chat-badge');
  if (cb) { cb.textContent = mb; cb.classList.toggle('hidden', mb === 0); }
}

function beat() {
  const target = state.user || (state.admin ? 'admin' : null);
  if (!target) return;
  db.presence[target] = now();

  fetch('/api/ping', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    body: JSON.stringify({ user: target })
  }).then(r => {
    const ct = r.headers.get('content-type') || '';
    if (!r.ok || !ct.includes('application/json')) return null;
    return r.json();
  }).then(d => {
    if (d && d.presence) {
      Object.keys(d.presence).forEach(u => {
        if (!db.presence[u] || d.presence[u] > db.presence[u]) db.presence[u] = d.presence[u];
      });
    }
    refreshBadges();
  }).catch(() => {});

  refreshBadges();
}

function showOnline() {
  const on = onlineUsers();
  const rows = on.map(u => {
    const name = u === 'admin' ? '👑 Founder / Admin' : displayNameOf(u);
    const loc = u === 'admin' ? 'Ladies Corner HQ' : (db.users[u]?.location || 'Unknown');
    const secs = Math.floor((now() - (db.presence[u] || now())) / 1000);
    return `
      <div class="online-row">
        ${avatarHTML(u, 'small')}
        <div>
          <div class="online-name">${esc(name)}</div>
          <div class="online-sub">${u === 'admin' ? '' : '@' + esc(u) + ' • '}📍 ${esc(loc)} • active ${secs}s ago</div>
        </div>
        <span class="online-pill">Online</span>
      </div>
    `;
  }).join('') || '<div class="empty">No one is online right now</div>';

  openModal(`
    <h3>Who's online</h3>
    <p class="modal-sub">${on.length} active right now • real-time</p>
    ${rows}
    <div class="modal-actions"><button class="btn btn-ghost" onclick="closeModal()">Close</button></div>
  `);
}

function isValidRealName(name) {
  const n = String(name || '').trim();
  if (n.length < 4 || n.length > 60) return false;
  if (!/^[A-Za-z\u00C0-\u024F' -]+$/.test(n)) return false;
  return n.split(/\s+/).filter(Boolean).length >= 2;
}

function isStrongPassword(pass) {
  const p = String(pass || '');
  return p.length >= 8 && /[a-z]/.test(p) && /[A-Z]/.test(p) && /[0-9]/.test(p) && /[^A-Za-z0-9]/.test(p);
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

function avatarHTML(username, size) {
  const cls = 'avatar ' + (size || '');
  const uname = String(username || '?');
  if (uname === 'admin') {
    return `<div class="${cls} avatar-fallback" style="background:linear-gradient(135deg,#7b2d6b,#c9184a)">🛡️</div>`;
  }
  const u = db.users ? db.users[uname] : null;
  if (u && u.avatar) return `<img class="${cls}" src="${u.avatar}" alt="">`;
  const name = String(u ? (u.displayName || uname) : uname);
  const colors = ['#ff4d8d','#c9184a','#b983ff','#7b2d6b','#f2b880','#ff8fb1'];
  const c = colors[uname.length % colors.length];
  return `<div class="${cls} avatar-fallback" style="background:${c}">${esc(name.slice(0,2).toUpperCase())}</div>`;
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

  if (!/^[a-z0-9_.]{3,20}$/.test(username)) return toast('Username: 3–20 chars, letters/numbers/_/.');
  if (!isValidRealName(displayName)) return toast('Enter real full name (First & Last, letters only)');
  if (!isStrongPassword(pass)) return toast('Password needs 8+ chars, uppercase, lowercase, number & symbol');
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
  cacheUsers();
  trackTraffic('interaction');
  apiSave(['users', 'settings'], true);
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
  cacheUsers();
  trackTraffic('interaction');
  apiSave(['users', 'settings'], true);
  enterApp();
}

function enterApp() {
  document.getElementById('auth-screen').classList.add('hidden');
  document.getElementById('app').classList.remove('hidden');
  renderHeaderAvatar();
  trackTraffic('view');
  showSection('feed');
  loadAnnouncement();
  beat();
  refreshBadges();
  setTimeout(checkAnnouncementPopup, 500);
}

function logout() {
  if (state.user) {
    delete db.presence[state.user];
    apiSave(['presence'], true);
  }
  state.user = null;
  state.chatWith = null;
  clearSession();
  document.getElementById('app').classList.add('hidden');
  document.getElementById('auth-screen').classList.remove('hidden');
  document.getElementById('login-pass').value = '';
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

function dataUrlSize(dataUrl) {
  const i = String(dataUrl || '').indexOf(',');
  if (i < 0) return 0;
  return Math.floor((dataUrl.length - i - 1) * 0.75);
}

function dataUrlToBlob(dataUrl) {
  const parts = String(dataUrl || '').split(',');
  const m = (parts[0] || '').match(/:(.*?);/);
  const mime = m ? m[1] : 'application/octet-stream';
  const bin = atob(parts[1] || '');
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type: mime });
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject();
    r.readAsDataURL(blob);
  });
}

async function uploadMediaDataUrl(dataUrl, kind) {
  const blob = dataUrlToBlob(dataUrl);
  const ext = blob.type.includes('webm') ? 'webm' :
              blob.type.includes('mp4') ? 'mp4' :
              blob.type.includes('png') ? 'png' :
              blob.type.includes('webp') ? 'webp' : 'jpg';
  const filename = kind + '-' + Date.now() + '.' + ext;

  async function tryUpload() {
    const fd = new FormData();
    fd.append('file', blob, filename);
    fd.append('kind', kind);
    const r = await fetch('/api/upload', {
      method: 'POST',
      body: fd,
      headers: { 'Accept': 'application/json' }
    });
    const ct = r.headers.get('content-type') || '';
    let data = null;
    if (ct.includes('application/json')) data = await r.json().catch(() => null);
    return { r, data };
  }

  try {
    let { r, data } = await tryUpload();
    if (r.status === 429) {
      await new Promise(res => setTimeout(res, 1500));
      ({ r, data } = await tryUpload());
    }
    if (r.ok && data && data.ok && data.url) return data.url;
  } catch (e) {}

  // Automatic per-post D1 fallback (each post has its own 2MB D1 row)
  const size = dataUrlSize(dataUrl);
  const maxFallback = kind === 'photo' ? 1250 * 1024 : 1100 * 1024;
  if (size <= maxFallback) return dataUrl;

  throw new Error(kind === 'video'
    ? 'Video too large for direct storage. Pick a shorter clip or configure Telegram.'
    : 'Photo too large. Pick a smaller photo.');
}
function onPostImages(e) {
  const files = Array.from(e.target.files || []);
  e.target.value = '';
  const maxN = db.settings.maxImages || 2;
  if (pendingImages.length + files.length > maxN) toast(`Max ${maxN} photos`);
  const take = files.slice(0, Math.max(0, maxN - pendingImages.length));
  if (!take.length) return;

  toast('Uploading photo(s)…');
  take.forEach(f => {
    const targetMB = state.tgConfigured ? (db.settings.maxImageMB || 1) : 0.35;
    compressImage(f, targetMB * 1024 * 1024)
      .then(dataUrl => uploadMediaDataUrl(dataUrl, 'photo'))
      .then(url => { pendingImages.push(url); renderImgPreview(); })
      .catch(err => toast('⚠️ ' + (err.message || 'Photo upload failed')));
  });
}
function renderImgPreview() {
  const el = document.getElementById('img-preview');
  if (!el) return;
  el.innerHTML = pendingImages.map((u, i) =>
    `<div><img src="${u}"><button type="button" onclick="pendingImages.splice(${i},1);renderImgPreview()">✕</button></div>`
  ).join('');
}

function getVideoDuration(file) {
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.preload = 'metadata';
    const url = URL.createObjectURL(file);
    v.onloadedmetadata = () => { URL.revokeObjectURL(url); resolve(isFinite(v.duration) ? v.duration : 0); };
    v.onerror = () => { URL.revokeObjectURL(url); resolve(0); };
    v.src = url;
  });
}

async function compressVideo(file, maxBytes, maxSec) {
  const duration = await getVideoDuration(file);
  if (duration > maxSec + 1) {
    throw new Error(`Video too long (${Math.ceil(duration)}s). Max ${maxSec}s`);
  }

  // Use original if already small enough
  if (file.size <= maxBytes && duration <= maxSec + 0.5) {
    const direct = await blobToDataUrl(file);
    if (dataUrlSize(direct) <= maxBytes) return direct;
  }

  if (typeof MediaRecorder === 'undefined') {
    const direct = await blobToDataUrl(file);
    if (dataUrlSize(direct) <= 1250 * 1024) return direct;
    throw new Error('Browser cannot compress video');
  }

  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.preload = 'auto';
  const srcUrl = URL.createObjectURL(file);
  video.src = srcUrl;

  await new Promise((res, rej) => {
    video.onloadeddata = res;
    video.onerror = () => rej(new Error('Could not read video'));
  });

  const baseW = video.videoWidth || 640;
  const baseH = video.videoHeight || 360;
  const scales = [0.75, 0.55, 0.4, 0.28, 0.2];
  const secs = Math.max(1, Math.min(maxSec, duration || maxSec));
  const baseBitrate = Math.max(80000, Math.floor((maxBytes * 8 * 0.75) / secs));
  let bestDataUrl = '';

  function pickMime() {
    const candidates = [
      'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
      'video/mp4',
      'video/webm;codecs=vp8,opus',
      'video/webm'
    ];
    for (const m of candidates) {
      if (MediaRecorder.isTypeSupported(m)) return m;
    }
    return '';
  }

  const mime = pickMime();
  if (!mime) throw new Error('Video recording not supported on this browser');

  for (let attempt = 0; attempt < scales.length; attempt++) {
    const scale = scales[attempt];
    const targetBitrate = Math.max(50000, Math.floor(baseBitrate * Math.pow(0.75, attempt)));
    const canvas = document.createElement('canvas');
    const w = Math.max(180, Math.round(baseW * scale));
    const h = Math.max(120, Math.round(baseH * scale));
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);

    const stream = canvas.captureStream(24);
    try {
      if (video.captureStream) {
        video.captureStream().getAudioTracks().forEach(t => stream.addTrack(t));
      }
    } catch (e) {}

    const chunks = [];
    const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: targetBitrate });
    recorder.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
    const stopped = new Promise(res => { recorder.onstop = res; });

    video.currentTime = 0;
    recorder.start(200);
    try { await video.play(); } catch (e) {}

    await new Promise(resolve => {
      const maxPlayMs = Math.min(maxSec, duration || maxSec) * 1000 + 400;
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        clearInterval(drawTimer);
        clearTimeout(maxTimer);
        resolve();
      };
      const maxTimer = setTimeout(finish, maxPlayMs);
      const draw = () => {
        if (finished) return;
        if (video.ended || video.currentTime >= maxSec) { finish(); return; }
        if (video.readyState >= 2) ctx.drawImage(video, 0, 0, w, h);
      };
      const drawTimer = setInterval(draw, 1000 / 24);
      draw();
      video.onended = finish;
    });

    try { recorder.stop(); } catch (e) {}
    await stopped;
    try { video.pause(); } catch (e) {}

    const blob = new Blob(chunks, { type: mime.split(';')[0] });
    const dataUrl = await blobToDataUrl(blob);
    if (dataUrlSize(dataUrl) > 0) bestDataUrl = dataUrl;
    if (dataUrlSize(dataUrl) <= maxBytes) break;
  }

  URL.revokeObjectURL(srcUrl);
  if (!bestDataUrl) throw new Error('Video compression failed');
  return bestDataUrl;
}
async function onPostVideos(e) {
  const files = Array.from(e.target.files || []);
  e.target.value = '';
  if (!files.length) return;

  const maxV = db.settings.maxVideos || 1;
  const maxMB = state.tgConfigured ? (db.settings.maxVideoMB || 3) : 0.75;
  const maxSec = db.settings.maxVideoSec || 30;
  if (pendingVideos.length >= maxV) return toast(`Max ${maxV} video per post`);

  const file = files[0];
  toast('Compressing short video… please wait');
  try {
    const dataUrl = await compressVideo(file, maxMB * 1024 * 1024, maxSec);
    toast('Uploading video… please wait');
    const url = await uploadMediaDataUrl(dataUrl, 'video');
    pendingVideos.push(url);
    renderVideoPreview();
    toast('Video ready 🎬');
  } catch (err) {
    toast('⚠️ ' + (err.message || 'Could not process video'));
  }
}
function renderVideoPreview() {
  const el = document.getElementById('video-preview');
  if (!el) return;
  el.innerHTML = pendingVideos.map((src, i) => `
    <div class="video-preview-item">
      <video src="${src}" controls playsinline muted></video>
      <button type="button" onclick="pendingVideos.splice(${i},1);renderVideoPreview()">✕</button>
    </div>
  `).join('');
}

function updateVideoHint() {
  const hint = document.getElementById('video-limit-hint');
  if (!hint) return;
  const maxV = db.settings.maxVideos || 1;
  const maxMB = db.settings.maxVideoMB || 5;
  const maxSec = db.settings.maxVideoSec || 60;
  hint.textContent = `🎬 Add short video — max ${maxV}, ≤ ${maxSec}s, ≤ ${maxMB} MB`;
}
function createPost() {
  if (!state.user) return toast('Login first');
  const btn = document.getElementById('post-btn');
  const textEl = document.getElementById('post-text');
  const anonEl = document.getElementById('post-anon');
  const text = textEl ? textEl.value.trim() : '';
  const anon = anonEl ? anonEl.checked : false;
  const imgs = pendingImages.slice();
  const vids = pendingVideos.slice();

  if (!text && !imgs.length && !vids.length) {
    return toast('Write something or add a photo/video');
  }

  if (btn) { btn.disabled = true; btn.textContent = 'Posting...'; }

  const newPost = {
    id: uid(), author: state.user, anonymous: anon, text,
    images: imgs, videos: vids, createdAt: now(),
    likes: [], comments: [], hidden: false
  };
  if (!Array.isArray(db.posts)) db.posts = [];
  db.posts.unshift(newPost);

  if (textEl) textEl.value = '';
  if (anonEl) anonEl.checked = false;
  pendingImages = [];
  pendingVideos = [];
  renderImgPreview();
  renderVideoPreview();

  trackTraffic('interaction');
  showSection('feed');
  toast(anon ? 'Posted anonymously 🌸' : 'Posted 🌸');
  apiSave(['posts', 'settings'], true);

  setTimeout(() => {
    if (btn) { btn.disabled = false; btn.textContent = 'Post to timeline'; }
  }, 600);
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
  try {
    const list = (Array.isArray(db.posts) ? db.posts : []).filter(p => p && !p.hidden);
    lastFeedSnap = JSON.stringify(list);

    const composer = state.user ? `
      <div class="fb-composer" onclick="showSection('post')">
        ${avatarHTML(state.user, 'small')}
        <div class="fb-composer-prompt">What's on your mind, ${esc((db.users[state.user]?.displayName || state.user).split(' ')[0])}?</div>
      </div>
    ` : '';

    if (!list.length) {
      c.innerHTML = composer + '<div class="empty">No posts yet.<br>Be the first sister to share 💗</div>';
      return;
    }
    c.innerHTML = composer + list.map(renderPost).join('');
  } catch (err) {
    c.innerHTML = `<div class="empty">⚠️ Feed error: ${esc(err.message)}</div>`;
  }
}

function refreshPost(id) {
  const p = db.posts.find(x => x.id === id);
  if (!p) return;
  document.querySelectorAll(`[data-post="${id}"]`).forEach(el => {
    const oldVideos = Array.from(el.querySelectorAll('video')).map(v => ({
      time: v.currentTime || 0, paused: v.paused, muted: v.muted
    }));
    el.outerHTML = renderPost(p);
    const newEl = document.querySelector(`[data-post="${id}"]`);
    if (newEl && oldVideos.length) {
      Array.from(newEl.querySelectorAll('video')).forEach((nv, idx) => {
        const old = oldVideos[idx];
        if (!old) return;
        nv.muted = old.muted;
        const apply = () => {
          try { nv.currentTime = old.time; } catch (e) {}
          if (!old.paused) nv.play().catch(() => {});
        };
        if (nv.readyState >= 1) apply();
        else nv.addEventListener('loadedmetadata', apply, { once: true });
      });
    }
  });
  lastFeedSnap = JSON.stringify((db.posts || []).filter(x => x && !x.hidden));
}

function renderPost(p) {
  try {
    const viewer = actorId();
    const authorId = p.author || 'admin';
    const authorName = p.anonymous ? 'Anonymous Sister' : displayNameOf(authorId);
    const likes = Array.isArray(p.likes) ? p.likes : [];
    const comments = Array.isArray(p.comments) ? p.comments : [];
    const images = Array.isArray(p.images) ? p.images : [];
    const videos = Array.isArray(p.videos) ? p.videos : [];
    const liked = viewer && likes.includes(viewer);
    const open = !!(state.openComments && state.openComments[p.id]);
    const canReveal = canRevealNow();
    const canDelete = (authorId === viewer && viewer) || isAdminNow();

    return `
      <article class="post-card" data-post="${p.id}">
        <div class="post-head">
          <div class="post-who ${p.anonymous ? '' : 'clickable'}"
            ${p.anonymous ? '' : `onclick="openUserProfile('${authorId}')"`}>
            ${p.anonymous
              ? `<div class="avatar avatar-fallback" style="background:#b983ff">?</div>`
              : avatarHTML(authorId)}
            <div>
              <div class="post-name">
                ${esc(authorName)}
                ${p.anonymous ? '<span class="chip alt">anonymous</span>' : ''}
                ${p.anonymous && canReveal ? `<span class="chip">real: @${esc(authorId)}</span>` : ''}
              </div>
              <div class="post-time">${timeAgo(p.createdAt || now())}</div>
            </div>
          </div>
          ${canDelete ? `<button class="icon-ghost" onclick="event.stopPropagation();deletePost('${p.id}')">🗑️</button>` : ''}
        </div>
        ${p.text ? `<div class="post-text">${esc(p.text)}</div>` : ''}
        ${images.length ? `<div class="post-images">${images.map(i => `<img src="${i}" onclick="openLightbox(this.src)">`).join('')}</div>` : ''}
       ${videos.length ? `<div class="post-videos">${videos.map(v => `<video src="${v}" controls playsinline webkit-playsinline preload="metadata"></video>`).join('')}</div>` : ''}
        <div class="post-actions">
          <button class="act ${liked ? 'on' : ''}" onclick="toggleLike('${p.id}')">${liked ? '❤️' : '🤍'} ${likes.length}</button>
          <button class="act" onclick="state.openComments['${p.id}']=!state.openComments['${p.id}'];refreshPost('${p.id}')">💬 ${comments.length}</button>
          <button class="act post-share-btn" onclick="sharePost('${p.id}')">📤 Share</button>
        </div>
        ${open ? renderComments(p) : ''}
      </article>
    `;
  } catch (err) {
    return `<div class="post-card"><div class="empty">⚠️ Could not render post</div></div>`;
  }
}

function renderComments(p) {
  const canReveal = canRevealNow();
  const list = (Array.isArray(p.comments) ? p.comments : []).map(c => `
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
  if (!Array.isArray(p.comments)) p.comments = [];
  p.comments.push({ id: uid(), author: user, anonymous: anon, text, createdAt: now() });
  delete commentDrafts[postId];

  const actor = anon ? 'Someone' : displayNameOf(user);
  if (p.author !== user) {
    addNotif(p.author, { type: 'comment', text: `${actor} commented on your post`, postId: p.id, from: user });
  }
  const prev = new Set(p.comments.slice(0, -1).map(c => c.author).filter(a => a !== user && a !== p.author));
  prev.forEach(a => addNotif(a, { type: 'reply', text: `${actor} replied on a post you commented on`, postId: p.id, from: user }));

  trackTraffic('interaction');
  apiSave(['posts', 'notifs', 'settings'], true);
  refreshPost(postId);
  toast(anon ? 'Replied anonymously 🌸' : 'Reply posted 🌸');
}

function toggleLike(id) {
  const user = actorId();
  if (!user) return;
  const p = db.posts.find(x => x.id === id);
  if (!p) return;
  if (!Array.isArray(p.likes)) p.likes = [];
  const i = p.likes.indexOf(user);
  if (i >= 0) p.likes.splice(i, 1);
  else p.likes.push(user);
  trackTraffic('interaction');
  apiSave(['posts', 'settings'], true);
  refreshPost(id);
}

function deletePost(id) {
  db.posts = db.posts.filter(p => p.id !== id);
  apiSave(['posts'], true);
  if (!document.getElementById('admin-panel').classList.contains('hidden')) renderAdminTab();
  else renderFeed();
}

function deleteComment(postId, commentId) {
  const p = db.posts.find(x => x.id === postId);
  if (!p) return;
  p.comments = (p.comments || []).filter(c => c.id !== commentId);
  apiSave(['posts'], true);
  if (!document.getElementById('admin-panel').classList.contains('hidden')) renderAdminTab();
  else refreshPost(postId);
}
function addNotif(username, payload) {
  if (!username || username === actorId()) return;
  db.notifs.unshift(Object.assign({ id: uid(), user: username, read: false, createdAt: now() }, payload));
  apiSave(['notifs']);
}

function openNotifications() {
  if (!state.user) return;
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
    if (n.from && db.users[n.from]) openUserProfile(n.from);
    return;
  }
  if (n.type === 'message' || n.type === 'admin_message') {
    showSection('inbox');
    openChat(n.from === 'admin' ? 'admin' : n.from);
    return;
  }
  if (n.type === 'warning') {
    openModal(`<h3>⚠️ Admin Warning</h3><p class="modal-sub">${esc(n.text)}</p>
      <div class="modal-actions"><button class="btn btn-primary" onclick="closeModal()">OK</button></div>`);
    return;
  }
  if (n.postId) {
    state.openComments[n.postId] = true;
    showSection('feed');
  }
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
    if (n.user === state.user && n.type === 'announcement' && !n.read) { n.read = true; changed = true; }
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
  if (s.announcementAt <= seen || lastPopupAt === s.announcementAt) return;
  const backdropHidden = document.getElementById('modal-backdrop')?.classList.contains('hidden');
  if (!backdropHidden || isTypingIn('app')) return;
  lastPopupAt = s.announcementAt;
  openAnnouncementModal();
  toast('📢 New announcement from Admin');
}

function sendAnnouncementToAll() {
  const el = document.getElementById('dash-announce') || document.getElementById('announce-text');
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
  apiSave(['settings', 'notifs'], true);
  loadAnnouncement();
  renderAdminTab();
  toast('Announcement sent to all users 📢');
}

function clearAnnouncement() {
  db.settings.announcement = '';
  db.settings.announcementAt = 0;
  apiSave(['settings'], true);
  loadAnnouncement();
  renderAdminTab();
  toast('Announcement cleared');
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
  let changed = false;
  db.messages.forEach(m => { if (m.to === state.user && m.from === partner && !m.read) { m.read = true; changed = true; } });
  if (changed) apiSave(['messages'], true);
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
  const text = input ? input.value.trim() : '';
  if (!text) return;

  db.messages.push({ id: uid(), from: state.user, to: state.chatWith, text, createdAt: now(), read: false });
  input.value = '';

  if (state.chatWith !== 'admin') {
    addNotif(state.chatWith, { type: 'message', text: `New message from ${displayNameOf(state.user)}`, from: state.user });
  }
  trackTraffic('interaction');
  apiSave(['messages', 'notifs', 'settings'], true);
  renderMessages();
  refreshBadges();
}

function sendFriendRequest(targetUsername, keepModal) {
  const from = actorId();
  const target = String(targetUsername || '').trim().toLowerCase();
  if (!from || state.admin) return toast('Login as a user to add friends');
  if (from === 'admin') return toast('Admin can message users directly');
  if (!target || target === from) return toast('Invalid username');
  if (!db.users[target]) return toast('User not found');

  const me = db.users[from];
  const them = db.users[target];
  if (!Array.isArray(me.friends)) me.friends = [];
  if (!Array.isArray(them.friendRequests)) them.friendRequests = [];

  if (me.friends.includes(target)) {
    if (keepModal) openUserProfile(target);
    return toast('Already friends');
  }
  if (them.friendRequests.includes(from)) return acceptFriendRequest(target, keepModal);

  them.friendRequests.push(from);
  addNotif(target, { type: 'friend_request', text: `👭 ${displayNameOf(from)} sent you a friend request`, from });
  trackTraffic('interaction');
  apiSave(['users', 'notifs', 'settings'], true);
  toast('Friend request sent to @' + target);

  if (keepModal) openUserProfile(target);
  else closeModal();
  if (state.activeSection === 'friends') renderFriends();
}

function acceptFriendRequest(fromUser, keepModal) {
  const meId = actorId();
  if (!meId || !db.users[meId] || !db.users[fromUser]) return;
  const me = db.users[meId];
  const them = db.users[fromUser];
  if (!Array.isArray(me.friends)) me.friends = [];
  if (!Array.isArray(them.friends)) them.friends = [];

  if (!me.friends.includes(fromUser)) me.friends.push(fromUser);
  if (!them.friends.includes(meId)) them.friends.push(meId);
  me.friendRequests = (me.friendRequests || []).filter(u => u !== fromUser);
  them.friendRequests = (them.friendRequests || []).filter(u => u !== meId);

  addNotif(fromUser, { type: 'friend_accept', text: `✅ ${displayNameOf(meId)} accepted your friend request`, from: meId });
  trackTraffic('interaction');
  apiSave(['users', 'notifs', 'settings'], true);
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
  apiSave(['users'], true);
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
  const friends = me.friends || [];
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
        ⏳ Sent Requests (${sentReqs.length})
      </div>
      ${sentReqs.map(u => `
        <div class="conv-item" onclick="openUserProfile('${u}')">
          ${avatarHTML(u)}
          <div class="conv-meta">
            <div class="conv-name">${esc(displayNameOf(u))}</div>
            <div class="conv-sub">@${esc(u)} • Waiting for reply</div>
          </div>
          <button class="btn btn-ghost btn-xs" disabled>⏳ REQUEST SENT</button>
        </div>
      `).join('')}
    </div>` : '';

  const listHTML = friends.length ? friends.map(f => {
    const fu = db.users[f];
    if (!fu) return '';
    return `
      <div class="conv-item">
        <div onclick="openUserProfile('${f}')" style="display:flex;gap:10px;align-items:center;flex:1;cursor:pointer">
          ${avatarHTML(f)}
          <div class="conv-meta">
            <div class="conv-name">${esc(displayNameOf(f))} ${on.includes(f) ? '• 🟢 online' : ''}</div>
            <div class="conv-sub">@${esc(f)} • 📍 ${esc(fu.location || 'Unknown')}</div>
          </div>
        </div>
        <button class="btn btn-primary btn-xs" onclick="showSection('inbox');openChat('${f}')">Message</button>
      </div>
    `;
  }).join('') : '<div class="empty">No friends yet.<br>Search a username above and send a request 💗</div>';

  document.getElementById('friends-list').innerHTML = `
    ${reqHTML}
    ${sentHTML}
    <div style="display:flex;justify-content:space-between;align-items:center;margin:14px 0 8px">
      <div style="font-size:.85rem;font-weight:600;color:var(--plum)">👭 My Friends (${friends.length})</div>
      <button class="btn btn-ghost btn-xs" onclick="shareApp()">📤 Share App</button>
    </div>
    ${listHTML}
  `;
}
async function shareApp() {
  const url = window.location.origin || 'https://ladiescorner.pages.dev';
  const text = '🌸 Join me on Ladies Corner — Safe haven for ladies!';
  if (navigator.share) {
    try { await navigator.share({ title: 'Ladies Corner', text, url }); return; } catch (e) {}
  }
  showShareModal(url);
}

function showShareModal(link) {
  const url = link || window.location.origin || 'https://ladiescorner.pages.dev';
  const text = '🌸 Join me on Ladies Corner — Safe haven for ladies! ' + url;
  const waUrl = 'https://wa.me/?text=' + encodeURIComponent(text);
  openModal(`
    <h3>📤 Share Ladies Corner</h3>
    <p class="modal-sub">Invite your sisters to join the safe space:</p>
    <input type="text" id="share-link-input" value="${esc(url)}" readonly onclick="this.select()">
    <div class="modal-actions" style="margin-top:10px;flex-wrap:wrap">
      <a class="share-btn-link" href="${waUrl}" target="_blank" rel="noopener" style="display:inline-flex;align-items:center;justify-content:center;padding:12px 18px;border-radius:14px;font-weight:600;text-decoration:none;color:#fff;background:linear-gradient(135deg,#22c55e,#16a34a);flex:1">💬 WhatsApp</a>
      <button class="btn btn-primary" onclick="copyShareLink('${esc(url)}')">📋 Copy Link</button>
    </div>
    <div class="modal-actions" style="margin-top:8px">
      <button class="btn btn-ghost" onclick="closeModal()">Close</button>
    </div>
  `);
}

function copyShareLink(url) {
  const link = url || window.location.origin || 'https://ladiescorner.pages.dev';
  const text = `🌸 Join me on Ladies Corner — Safe haven for ladies!\n${link}`;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => { toast('Invite link copied 🌸'); closeModal(); })
      .catch(() => { toast('Copy failed — select link manually'); });
  } else {
    const inp = document.getElementById('share-link-input');
    if (inp) { inp.select(); document.execCommand('copy'); }
    toast('Link copied 🌸');
    closeModal();
  }
}

function sharePost(postId) {
  const p = db.posts.find(x => x.id === postId);
  if (!p) return;
  const url = window.location.origin || 'https://ladiescorner.pages.dev';
  const author = p.anonymous ? 'Anonymous Sister' : displayNameOf(p.author);
  const text = `${author} on Ladies Corner:\n${p.text || '(media post)'}\n${url}`;
  if (navigator.share) {
    navigator.share({ title: 'Ladies Corner', text, url }).catch(() => showShareModal(url));
  } else {
    showShareModal(url);
  }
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
  const fCount = (u.friends || []).length;

  let actions = '';
  if (isMe) {
    actions = `
      <button class="btn btn-primary btn-sm" onclick="closeModal();showSection('profile')">👤 My Profile</button>
      <button class="btn btn-ghost btn-sm" onclick="closeModal();openEditProfile()">✏️ Edit Profile</button>
      <button class="btn btn-ghost btn-sm" onclick="closeModal();showMyFriendsModal()">👭 My Friends</button>
      <button class="btn btn-ghost btn-sm" onclick="closeModal();shareApp()">📤 Share App</button>
    `;
  } else {
    let friendBtn = '';
    if (state.admin || viewer === 'admin') friendBtn = '';
    else if (isFriend) friendBtn = `<button class="btn btn-ghost btn-sm" disabled>✓ FRIENDS</button>`;
    else if (sentByThem) {
      friendBtn = `
        <button class="btn btn-sm btn-accept" onclick="acceptFriendRequest('${username}', true)">✅ ACCEPT REQUEST</button>
        <button class="btn btn-sm btn-reject" onclick="rejectFriendRequest('${username}', true)">❌ Reject</button>
      `;
    } else if (sentByMe) friendBtn = `<button class="btn btn-ghost btn-sm btn-sent" disabled>⏳ REQUEST SENT</button>`;
    else friendBtn = `<button class="btn btn-primary btn-sm" onclick="sendFriendRequest('${username}', true)">➕ ADD FRIEND</button>`;

    actions = `
      ${friendBtn}
      <button class="btn btn-ghost btn-sm" onclick="messageFromProfile('${username}')">💬 Message</button>
      <button class="btn btn-ghost btn-sm" onclick="showUserFriendsModal('${username}')">👭 Friends (${fCount})</button>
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
  if (state.admin) { adminTab = 'mod'; renderAdminPanel(); }
  else { showSection('inbox'); openChat('admin'); }
}

function showMyFriendsModal() {
  if (!state.user || !db.users[state.user]) return toast('Login first');
  const me = db.users[state.user];
  const friends = me.friends || [];
  const on = onlineUsers();
  const rows = friends.map(f => {
    const fu = db.users[f];
    if (!fu) return '';
    return `
      <div class="conv-item" style="margin-bottom:8px">
        <div onclick="closeModal();openUserProfile('${f}')" style="display:flex;gap:10px;align-items:center;flex:1;cursor:pointer">
          ${avatarHTML(f)}
          <div class="conv-meta">
            <div class="conv-name">${esc(displayNameOf(f))} ${on.includes(f) ? '🟢' : ''}</div>
            <div class="conv-sub">@${esc(f)} • 📍 ${esc(fu.location || 'Unknown')}</div>
          </div>
        </div>
        <button class="btn btn-primary btn-xs" onclick="closeModal();showSection('inbox');openChat('${f}')">Chat</button>
      </div>
    `;
  }).join('');
  openModal(`
    <h3>👭 My Friends (${friends.length})</h3>
    <p class="modal-sub">Tap a friend to view profile or chat</p>
    <div style="max-height:55vh;overflow-y:auto">${rows || '<div class="empty">No friends yet. Go to Friends tab to add sisters 💗</div>'}</div>
    <div class="modal-actions" style="margin-top:12px">
      <button class="btn btn-primary" onclick="closeModal();showSection('friends')">Manage Friends</button>
      <button class="btn btn-ghost" onclick="closeModal()">Close</button>
    </div>
  `);
}

function showUserFriendsModal(username) {
  const u = db.users[username];
  if (!u) return toast('User not found');
  const friends = u.friends || [];
  const on = onlineUsers();
  const rows = friends.map(f => {
    const fu = db.users[f];
    if (!fu) return '';
    return `
      <div class="conv-item" onclick="openUserProfile('${f}')">
        ${avatarHTML(f)}
        <div class="conv-meta">
          <div class="conv-name">${esc(displayNameOf(f))} ${on.includes(f) ? '🟢' : ''}</div>
          <div class="conv-sub">@${esc(f)} • 📍 ${esc(fu.location || 'Unknown')}</div>
        </div>
      </div>
    `;
  }).join('');
  openModal(`
    <h3>👭 ${esc(displayNameOf(username))}'s Friends (${friends.length})</h3>
    <div style="max-height:55vh;overflow-y:auto;margin-top:10px">${rows || '<div class="empty">No friends yet</div>'}</div>
    <div class="modal-actions" style="margin-top:12px">
      <button class="btn btn-ghost" onclick="openUserProfile('${username}')">Back to Profile</button>
      <button class="btn btn-ghost" onclick="closeModal()">Close</button>
    </div>
  `);
}

function renderProfile() {
  const me = db.users[state.user];
  if (!me) return;
  const posts = db.posts.filter(p => p.author === state.user && !p.hidden);
  const friendsCount = (me.friends || []).length;

  document.getElementById('profile-avatar').innerHTML = avatarHTML(state.user, 'big');
  document.getElementById('profile-name').textContent = me.displayName || state.user;
  document.getElementById('profile-handle').textContent = '@' + state.user;
  document.getElementById('profile-bio').textContent = me.bio || '';
  document.getElementById('profile-location').textContent = me.location ? '📍 ' + me.location : '';
  document.getElementById('stat-posts').textContent = posts.length;
  document.getElementById('stat-friends').textContent = friendsCount;

  const statFriends = document.getElementById('stat-friends');
  if (statFriends) { statFriends.style.cursor = 'pointer'; statFriends.onclick = showMyFriendsModal; }

  let extra = document.getElementById('profile-extra-actions');
  if (!extra) {
    extra = document.createElement('div');
    extra.id = 'profile-extra-actions';
    extra.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:12px;width:100%';
    const card = document.querySelector('#profile .profile-card');
    if (card) card.insertBefore(extra, card.querySelector('.file-drop'));
  }
  extra.innerHTML = `
    <button class="btn btn-ghost btn-sm" onclick="showMyFriendsModal()">👭 My Friends (${friendsCount})</button>
    <button class="btn btn-ghost btn-sm" onclick="shareApp()">📤 Share App</button>
  `;

  let pWrap = document.getElementById('profile-posts');
  if (!pWrap) {
    pWrap = document.createElement('div');
    pWrap.id = 'profile-posts';
    pWrap.className = 'profile-posts';
    const sec = document.getElementById('profile');
    if (sec) sec.appendChild(pWrap);
  }
  pWrap.innerHTML = posts.length
    ? `<div style="font-size:.85rem;font-weight:600;color:var(--plum);margin-bottom:4px">📝 My Posts (${posts.length})</div>` + posts.map(renderPost).join('')
    : '';
}

function onProfileUpload(e) {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  toast('Uploading profile photo…');
  compressImage(f, 1024 * 1024)
    .then(dataUrl => uploadMediaDataUrl(dataUrl, 'photo'))
    .then(url => {
      db.users[state.user].avatar = url;
      cacheUsers();
      apiSave(['users'], true);
      renderProfile();
      renderHeaderAvatar();
      toast('Profile picture updated 🌸');
    })
    .catch(err => toast('⚠️ ' + (err.message || 'Image error')));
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
  if (pass && !isStrongPassword(pass)) return toast('Password needs 8+ chars, uppercase, lowercase, number & symbol');

  me.displayName = name; me.realName = name;
  me.location = loc; me.bio = bio;
  if (pass) me.password = pass;

  cacheUsers();
  apiSave(['users'], true);
  closeModal();
  renderProfile();
  renderHeaderAvatar();
  toast('Profile updated 🌸');
}

function onLogoTap(e) {
  if (e) e.preventDefault();
  state.logoTaps++;
  clearTimeout(state.logoTimer);
  state.logoTimer = setTimeout(() => { state.logoTaps = 0; }, 1200);
  if (state.logoTaps >= 6) { state.logoTaps = 0; openSuperLogin(); }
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
  if (u.toLowerCase() !== String(s.superUser || DEFAULTS.superUser).toLowerCase() || p !== String(s.superPass || DEFAULTS.superPass)) {
    return toast('Invalid founder credentials');
  }
  state.admin = { type: 'super', username: s.superUser };
  adminTab = 'dash';
  saveAdminSession(state.admin);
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
    adminTab = 'dash'; saveAdminSession(state.admin); closeModal(); return openAdminPanel();
  }
  const target = db.users[u];
  if (target && target.role === 'admin' && target.password === p) {
    state.admin = { type: 'admin', username: u };
    adminTab = 'dash'; saveAdminSession(state.admin); closeModal(); return openAdminPanel();
  }
  if (p === s.adminPass) {
    const firstAdmin = Object.keys(db.users).find(x => db.users[x].role === 'admin');
    if (firstAdmin) {
      state.admin = { type: 'admin', username: firstAdmin };
      adminTab = 'dash'; saveAdminSession(state.admin); closeModal(); return openAdminPanel();
    }
  }
  toast('Not an admin account');
}

function showSection(id) {
  state.activeSection = id;
  document.querySelectorAll('.section').forEach(s => s.classList.add('hidden'));
  const el = document.getElementById(id);
  if (el) el.classList.remove('hidden');
  document.querySelectorAll('.nav-item').forEach(b => b.classList.toggle('active', b.dataset.section === id));
  trackTraffic('view');
  if (id === 'feed') renderFeed();
  if (id === 'inbox') renderConversations();
  if (id === 'friends') renderFriends();
  if (id === 'profile') renderProfile();
  if (id === 'post') updateVideoHint();
  window.scrollTo(0, 0);
}

function openAdminPanel() {
  if (state.admin) saveAdminSession(state.admin);
  document.getElementById('app').classList.add('hidden');
  document.getElementById('auth-screen').classList.add('hidden');
  document.getElementById('admin-panel').classList.remove('hidden');
  beat();
  renderAdminPanel();
}
function closeAdminPanel() {
  clearAdminSession();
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
  const u = state.admin?.username;
  const d = isSuper ? ALL_DUTIES : (db.users[u]?.duties || {});
  const unread = adminUnreadCount();
  const tabs = [
    { id: 'dash', label: '📊 Dashboard' },
    { id: 'live', label: '📱 Live Feed' }
  ];
  if (isSuper || d.view_stats || d.warn_user || d.ban_user || d.mute_user) tabs.push({ id: 'people', label: '👥 People' });
  if (isSuper || d.moderate_posts || d.moderate_comments || d.identity_reveal || d.reply_inbox || d.announcements || d.pause_chat) {
    tabs.push({ id: 'mod', label: `🛡️ Mod & Inbox${unread ? ` (${unread})` : ''}` });
  }
  if (isSuper) tabs.push({ id: 'settings', label: '⚙️ Settings' });
  return tabs;
}

function renderAdminPanel() {
  if (!state.admin) return;
  const tabs = adminTabs();
  if (!tabs.find(x => x.id === adminTab)) adminTab = 'dash';
  const isSuper = state.admin.type === 'super';
  document.getElementById('admin-panel').innerHTML = `
    <div class="panel-top">
      <div>
        <div class="panel-title">${isSuper ? '👑 Founder Panel' : '🛡️ Admin Panel'}</div>
        <div class="panel-user">${isSuper ? 'Super Admin' : esc(state.admin.username)} • ${onlineUsers().length} online</div>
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
  try {
    if (adminTab === 'dash') el.innerHTML = tabDash();
    else if (adminTab === 'live') el.innerHTML = tabLive();
    else if (adminTab === 'people') el.innerHTML = tabPeople();
    else if (adminTab === 'mod') el.innerHTML = tabMod();
    else if (adminTab === 'settings') el.innerHTML = tabSettings();
    else el.innerHTML = tabDash();
  } catch (err) {
    el.innerHTML = `<div class="adm-card"><h3>⚠️ Panel error</h3><div class="adm-text">${esc(err.message)}</div></div>`;
  }
}

function tabDash() {
  const isSuper = state.admin.type === 'super';
  const d = isSuper ? ALL_DUTIES : (db.users[state.admin.username]?.duties || {});
  const canStats = isSuper || d.view_stats;
  const unread = adminUnreadCount();
  const on = onlineUsers();
  const traffic = Object.assign({ day: todayKey(), views: 0, interactions: 0 }, db.settings.traffic || {});
    const tr = traffic.day === todayKey() ? traffic : { views: 0, interactions: 0 };

  const locCount = {};
  Object.values(db.users).forEach(u => {
    const loc = (u.location || 'Unknown').trim() || 'Unknown';
    locCount[loc] = (locCount[loc] || 0) + 1;
  });
  const topLoc = Object.entries(locCount).sort((a, b) => b[1] - a[1]).slice(0, 8);

  const onlineRows = on.map(u => {
    const loc = u === 'admin' ? 'Ladies Corner HQ' : (db.users[u]?.location || 'Unknown');
    const name = u === 'admin' ? '👑 Founder / Admin' : displayNameOf(u);
    return `
      <div class="mini-row">
        <span class="mini-dot"></span>
        <span>${esc(name)}</span>
        <span class="loc">📍 ${esc(loc)}</span>
      </div>
    `;
  }).join('') || '<div class="empty" style="padding:10px">No users online right now</div>';

  const canAnnounce = isSuper || d.announcements;
  const canPause = isSuper || d.pause_chat;

  return `
    ${unread ? `
      <div class="adm-card" style="border-color:#ff4d8d">
        <div class="adm-row">
          <span>💬 <strong>${unread} unread admin message${unread === 1 ? '' : 's'}</strong></span>
          <button class="btn btn-xs btn-primary" onclick="adminTab='mod';renderAdminPanel()">Open Inbox</button>
        </div>
      </div>` : ''}

    ${canStats ? `
      <div class="dash-grid">
        <div class="stat-tile"><b>${on.length}</b><span>Online now</span></div>
        <div class="stat-tile"><b>${Object.keys(db.users).length}</b><span>Total users</span></div>
        <div class="stat-tile"><b>${activeTodayCount()}</b><span>Active today</span></div>
        <div class="stat-tile"><b>${db.posts.filter(p => !p.hidden).length}</b><span>Posts</span></div>
      </div>

      <div class="traffic-line">
        <span>📈 Traffic today: <strong>${tr.views}</strong> views</span>
        <span>⚡ <strong>${tr.interactions}</strong> interactions</span>
        <span>💬 <strong>${db.messages.length}</strong> msgs</span>
      </div>

      <div class="adm-card">
        <h3>🟢 Online now (${on.length}) — real-time</h3>
        <div class="mini-online">${onlineRows}</div>
      </div>

      <div class="adm-card">
        <h3>📍 Top user locations</h3>
        <div class="loc-chips">
          ${topLoc.map(([loc, n]) => `<span class="loc-chip">${esc(loc)}: <strong>${n}</strong></span>`).join('') || '<span class="loc-chip">No data</span>'}
        </div>
      </div>
    ` : ''}

    ${canAnnounce ? `
      <div class="adm-card">
        <h3>📢 Quick Announcement</h3>
        <textarea id="dash-announce" placeholder="Write announcement to notify all users...">${esc(db.settings.announcement || '')}</textarea>
        <div class="adm-actions">
          <button class="btn btn-xs btn-primary" onclick="sendAnnouncementToAll()">Send to all</button>
          <button class="btn btn-xs btn-danger" onclick="clearAnnouncement()">Clear</button>
        </div>
        ${db.settings.announcementAt ? `<div class="adm-time" style="margin-top:6px">Last sent: ${timeAgo(db.settings.announcementAt)}</div>` : ''}
      </div>` : ''}

    ${canPause ? `
      <div class="adm-card">
        <div class="adm-row">
          <span>🛑 Chatting: <strong>${db.settings.chatPaused ? 'PAUSED' : 'ACTIVE'}</strong></span>
          <button class="btn btn-xs btn-primary" onclick="db.settings.chatPaused=!db.settings.chatPaused;apiSave(['settings'],true);renderAdminTab()">
            ${db.settings.chatPaused ? 'Resume' : 'Pause'}
          </button>
        </div>
      </div>` : ''}
  `;
}

function tabLive() {
  const posts = (Array.isArray(db.posts) ? db.posts : []).filter(p => !p.hidden);
  const unread = adminUnreadCount();
  let feedHTML = '<div class="empty">No posts yet</div>';
  if (posts.length) {
    try { feedHTML = posts.map(renderPost).join(''); }
    catch (err) { feedHTML = `<div class="empty">Could not render feed: ${esc(err.message)}</div>`; }
  }
  return `
    <div class="adm-card">
      <h3>👑 Post as Founder / Admin</h3>
      <textarea id="admin-post-text" placeholder="Write a post for the timeline..."></textarea>
      <div class="adm-actions">
        <button class="btn btn-xs btn-primary" onclick="createAdminPost()">Post to Timeline</button>
      </div>
    </div>

    ${unread ? `<div class="adm-card" style="border-color:#ff4d8d">
      <div class="adm-row"><span>💬 ${unread} unread admin message(s)</span>
      <button class="btn btn-xs btn-primary" onclick="adminTab='mod';renderAdminPanel()">Open Inbox</button></div>
    </div>` : ''}

    <div class="adm-card">
      <h3>📱 Live Timeline (${posts.length})</h3>
      <div id="admin-live-feed">${feedHTML}</div>
    </div>
  `;
}

function createAdminPost() {
  const el = document.getElementById('admin-post-text');
  const text = el ? el.value.trim() : '';
  if (!text) return toast('Write something first');
  const author = state.admin?.type === 'super' ? 'admin' : (state.admin?.username || 'admin');

  db.posts.unshift({
    id: uid(), author, anonymous: false, text,
    images: [], videos: [], createdAt: now(), likes: [], comments: [], hidden: false
  });
  trackTraffic('interaction');
  apiSave(['posts', 'settings'], true);
  if (el) el.value = '';
  toast('Posted to timeline 👑');
  renderAdminTab();
}
function tabPeople() {
  return `
    <div class="adm-card">
      <input type="text" id="people-search" value="${esc(peopleFilter)}"
        placeholder="Search by name, @username or location..."
        oninput="peopleFilter=this.value;renderPeopleList()">
    </div>
    <div id="people-list">${renderPeopleListHTML()}</div>
  `;
}

function renderPeopleList() {
  const el = document.getElementById('people-list');
  if (el) el.innerHTML = renderPeopleListHTML();
}

function renderPeopleListHTML() {
  const isSuper = state.admin?.type === 'super';
  const d = isSuper ? ALL_DUTIES : (db.users[state.admin?.username]?.duties || {});
  const on = onlineUsers();
  const q = peopleFilter.trim().toLowerCase();

  const users = Object.keys(db.users).filter(u => {
    if (!q) return true;
    const usr = db.users[u];
    return u.includes(q) ||
      String(usr.displayName || '').toLowerCase().includes(q) ||
      String(usr.location || '').toLowerCase().includes(q);
  });

  if (!users.length) return '<div class="empty">No matching users</div>';

  return users.map(u => {
    const user = db.users[u];
    const online = on.includes(u);
    const dutyKeys = Object.keys(ALL_DUTIES);

    const dutiesHTML = (isSuper && user.role === 'admin') ? `
      <details class="duties-box">
        <summary style="cursor:pointer;color:#ffb0cd">🛡️ Assign duties (${dutyKeys.filter(k => user.duties?.[k]).length})</summary>
        <div class="duties-grid">
          ${dutyKeys.map(k => `
            <label>
              <input type="checkbox" ${user.duties?.[k] ? 'checked' : ''}
                onchange="toggleDuty('${u}','${k}',this.checked)">
              <span>${ALL_DUTIES[k]}</span>
            </label>
          `).join('')}
        </div>
      </details>
    ` : '';

    return `
      <div class="people-row">
        <div onclick="openUserProfile('${u}')" style="display:flex;gap:8px;align-items:center;cursor:pointer">
          ${avatarHTML(u, 'small')}
          <div class="people-info">
            <div class="people-name">
              ${esc(user.displayName || u)}
              ${user.role === 'admin' ? '<span class="chip alt">admin</span>' : ''}
              ${user.banned ? '<span class="chip muted">banned</span>' : ''}
              ${user.muted ? '<span class="chip muted">muted</span>' : ''}
            </div>
            <div class="people-sub">@${esc(u)} • 📍 ${esc(user.location || 'Unknown')} ${online ? '• 🟢 online' : ''}</div>
          </div>
        </div>
        <div class="adm-compact-actions">
          ${isSuper ? `<button class="btn" onclick="promoteUser('${u}')">${user.role === 'admin' ? 'Demote' : 'Make Admin'}</button>` : ''}
          ${(isSuper || d.reply_inbox) ? `<button class="btn" onclick="messageUser('${u}')">Msg</button>` : ''}
          ${(isSuper || d.warn_user) ? `<button class="btn" onclick="warnUser('${u}')">Warn</button>` : ''}
          ${(isSuper || d.mute_user) ? `<button class="btn" onclick="toggleMute('${u}')">${user.muted ? 'Unmute' : 'Mute'}</button>` : ''}
          ${(isSuper || d.ban_user) ? `<button class="btn btn-danger" onclick="toggleBan('${u}')">${user.banned ? 'Unban' : 'Ban'}</button>` : ''}
          ${isSuper ? `<button class="btn btn-danger" onclick="deleteAccount('${u}')">Del</button>` : ''}
        </div>
        ${dutiesHTML}
      </div>
    `;
  }).join('');
}

function toggleDuty(u, duty, on) {
  if (state.admin?.type !== 'super') return;
  if (!db.users[u]) return;
  if (!db.users[u].duties) db.users[u].duties = {};
  db.users[u].duties[duty] = on;
  apiSave(['users'], true);
  toast((on ? 'Enabled' : 'Disabled') + ' • ' + ALL_DUTIES[duty]);
}

function promoteUser(u) {
  if (state.admin?.type !== 'super') return toast('Super Admin only');
  const user = db.users[u];
  if (!user) return;
  if (user.role === 'admin') {
    user.role = 'user'; user.duties = {};
    toast(u + ' demoted to user');
  } else {
    user.role = 'admin';
    user.duties = { moderate_posts: true, moderate_comments: true, reply_inbox: true, view_stats: true };
    toast(u + ' promoted to admin 🛡️');
  }
  apiSave(['users'], true);
  renderAdminTab();
}

function toggleBan(u) {
  db.users[u].banned = !db.users[u].banned;
  apiSave(['users'], true);
  renderAdminTab();
  toast(db.users[u].banned ? u + ' banned' : u + ' unbanned');
}

function toggleMute(u) {
  db.users[u].muted = !db.users[u].muted;
  apiSave(['users'], true);
  renderAdminTab();
  toast(db.users[u].muted ? u + ' muted' : u + ' unmuted');
}

function deleteAccount(u) {
  if (state.admin?.type !== 'super') return toast('Super Admin only');
  delete db.users[u];
  Object.values(db.users).forEach(x => x.friends = (x.friends || []).filter(f => f !== u));
  cacheUsers();
  apiSave(['users'], true);
  renderAdminTab();
  toast('Account deleted');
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
  apiSave(['notifs'], true);
  closeModal();
  toast('Warning sent to ' + u);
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
  addNotif(u, { type: 'admin_message', text: 'New message from the admin team', from: 'admin' });
  apiSave(['messages', 'notifs'], true);
  closeModal();
  renderAdminTab();
  toast('Sent to ' + u);
}
function tabMod() {
  const isSuper = state.admin.type === 'super';
  const d = isSuper ? ALL_DUTIES : (db.users[state.admin.username]?.duties || {});
  const canInbox = isSuper || d.reply_inbox;
  const canMod = isSuper || d.moderate_posts || d.moderate_comments || d.identity_reveal;
  const reveal = isSuper || d.identity_reveal;

  let inboxHTML = '';
  if (canInbox) {
    const msgs = db.messages.filter(m => m.to === 'admin' || m.from === 'admin');
    const threads = {};
    msgs.forEach(m => {
      const k = m.from === 'admin' ? m.to : m.from;
      if (!threads[k]) threads[k] = [];
      threads[k].push(m);
    });
    const keys = Object.keys(threads).sort((a, b) => {
      const ta = threads[a][threads[a].length - 1].createdAt || 0;
      const tb = threads[b][threads[b].length - 1].createdAt || 0;
      return tb - ta;
    });

    inboxHTML = `
      <div class="adm-card">
        <h3>💬 Support Inbox (${keys.length})</h3>
        ${keys.length ? keys.map(u => {
          const list = threads[u].sort((a, b) => a.createdAt - b.createdAt);
          const unread = list.filter(m => m.to === 'admin' && !m.read).length;
          return `
            <div class="thread-box" style="${unread ? 'border:1px solid #ff4d8d' : ''}">
              <div class="adm-row">
                <div style="display:flex;gap:8px;align-items:center">
                  ${avatarHTML(u, 'small')}
                  <div>
                    <div class="people-name">${esc(displayNameOf(u))} ${unread ? `<span class="chip alt">${unread} new</span>` : ''}</div>
                    <div class="people-sub">@${esc(u)}</div>
                  </div>
                </div>
                <div class="adm-compact-actions">
                  ${unread ? `<button class="btn" onclick="markThreadRead('${u}')">Mark read</button>` : ''}
                  <button class="btn btn-danger" onclick="deleteThread('${u}')">Clear thread</button>
                </div>
              </div>
              <div class="adm-comments">
                ${list.map(m => `
                  <div class="adm-comment" style="${m.to === 'admin' && !m.read ? 'border-left:3px solid #ff4d8d' : (m.from === 'admin' ? 'background:#3d2344' : '')}">
                    <strong>${m.from === 'admin' ? 'Admin' : esc(displayNameOf(m.from))}</strong>
                    <span class="adm-text">${esc(m.text)}</span>
                    <span class="adm-time">${timeAgo(m.createdAt)}</span>
                    <button class="btn btn-xs btn-danger" onclick="deleteMessage('${m.id}')">🗑️</button>
                  </div>
                `).join('')}
              </div>
              <div class="adm-actions">
                <input type="text" id="reply-${u}" placeholder="Reply to @${esc(u)}..." style="flex:1;min-width:120px">
                <button class="btn btn-xs btn-primary" onclick="replyAdmin('${u}')">Reply</button>
              </div>
            </div>
          `;
        }).join('') : '<div class="empty">No admin messages yet</div>'}
      </div>
    `;

    const privateMsgs = db.messages.filter(m => m.from !== 'admin' && m.to !== 'admin');
    if (privateMsgs.length) {
      inboxHTML += `
        <div class="adm-card">
          <h3>🔒 All Private Chats (${privateMsgs.length})</h3>
          ${privateMsgs.slice().reverse().map(m => `
            <div class="adm-comment" style="margin-bottom:6px">
              <strong>${esc(displayNameOf(m.from))} → ${esc(displayNameOf(m.to))}</strong>
              <span class="adm-text">${esc(m.text)}</span>
              <span class="adm-time">${timeAgo(m.createdAt)}</span>
              <button class="btn btn-xs btn-danger" onclick="deleteMessage('${m.id}')">🗑️</button>
            </div>
          `).join('')}
        </div>
      `;
    }
  }

  let modHTML = '';
  if (canMod) {
    const posts = (Array.isArray(db.posts) ? db.posts : []);
    modHTML = `
      <div class="adm-card">
        <h3>📝 Posts & Comments Moderation (${posts.length})</h3>
        ${posts.length ? posts.map(p => `
          <div class="mod-post">
            <div class="adm-row">
              <div style="display:flex;gap:8px;align-items:center">
                ${avatarHTML(p.author, 'small')}
                <div>
                  <div class="people-name">
                    ${p.anonymous ? 'Anonymous Sister' : esc(displayNameOf(p.author))}
                    ${p.hidden ? '<span class="chip muted">hidden</span>' : ''}
                  </div>
                  <div class="people-sub">${timeAgo(p.createdAt)}</div>
                </div>
              </div>
              ${reveal && p.anonymous ? `<span class="chip">real: @${esc(p.author)}</span>` : ''}
            </div>
            ${p.text ? `<div class="adm-text">${esc(p.text)}</div>` : ''}
            <div class="adm-compact-actions">
              <button class="btn" onclick="const x=db.posts.find(z=>z.id==='${p.id}');x.hidden=!x.hidden;apiSave(['posts'],true);renderAdminTab()">${p.hidden ? 'Unhide' : 'Hide'}</button>
              <button class="btn btn-danger" onclick="deletePost('${p.id}')">Delete</button>
              ${reveal ? `<button class="btn" onclick="messageUser('${p.author}')">Msg author</button>` : ''}
            </div>
            ${(p.comments || []).length ? `<div class="adm-comments">
              ${p.comments.map(c => `
                <div class="adm-comment">
                  <strong>${c.anonymous ? 'Anon' : esc(displayNameOf(c.author))}</strong>
                  <span class="adm-text">${esc(c.text)}</span>
                  ${reveal && c.anonymous ? `<span class="chip">real: @${esc(c.author)}</span>` : ''}
                  ${(isSuper || d.moderate_comments) ? `<button class="btn btn-xs btn-danger" onclick="deleteComment('${p.id}','${c.id}')">Del</button>` : ''}
                </div>
              `).join('')}
            </div>` : ''}
          </div>
        `).join('') : '<div class="empty">No posts yet</div>'}
      </div>
    `;
  }

  return inboxHTML + modHTML || '<div class="adm-card"><div class="empty">No permissions assigned</div></div>';
}

function markThreadRead(u) {
  db.messages.forEach(m => { if (m.from === u && m.to === 'admin') m.read = true; });
  apiSave(['messages'], true);
  renderAdminPanel();
  toast('Marked as read');
}

function deleteMessage(msgId) {
  if (!state.admin) return toast('Admin only');
  db.messages = db.messages.filter(m => m.id !== msgId);
  apiSave(['messages'], true);
  renderAdminTab();
  toast('Message deleted 🗑️');
}

function deleteThread(username) {
  if (!state.admin) return toast('Admin only');
  db.messages = db.messages.filter(m =>
    !((m.from === username && m.to === 'admin') || (m.from === 'admin' && m.to === username))
  );
  apiSave(['messages'], true);
  renderAdminTab();
  toast('Thread cleared');
}

function replyAdmin(u) {
  const el = document.getElementById('reply-' + u);
  const text = el ? el.value.trim() : '';
  if (!text) return;
  db.messages.push({ id: uid(), from: 'admin', to: u, text, createdAt: now(), read: false });
  db.messages.forEach(m => { if (m.from === u && m.to === 'admin') m.read = true; });
  addNotif(u, { type: 'admin_message', text: 'New message from the admin team', from: 'admin' });
  trackTraffic('interaction');
  apiSave(['messages', 'notifs', 'settings'], true);
  renderAdminPanel();
  toast('Reply sent to @' + u);
}

function tabSettings() {
  const s = db.settings;
  return `
    <div class="adm-card">
      <h3>🔐 Founder Credentials</h3>
      <input type="text" id="set-su" value="${esc(s.superUser)}" placeholder="Founder email">
      <input type="password" id="set-sp" value="${esc(s.superPass)}" placeholder="Founder password">
      <div class="adm-actions">
        <button class="btn btn-xs btn-primary" onclick="saveFounderCreds()">Save</button>
      </div>
    </div>

    <div class="adm-card">
      <h3>🛡️ Master Admin Password</h3>
      <input type="password" id="set-ap" value="${esc(s.adminPass)}" placeholder="Master admin password">
      <div class="adm-actions">
        <button class="btn btn-xs btn-primary" onclick="saveMasterPass()">Save</button>
      </div>
    </div>

    <div class="adm-card">
      <h3>🤖 Telegram Media Storage</h3>
      <p class="adm-time">Stores photos & videos in Telegram so D1 stays tiny.</p>
      <label class="adm-time">Bot Token</label>
      <input type="text" id="set-tg-token" value="${esc(s.telegramToken || '')}" placeholder="738...:AA...">
      <label class="adm-time">Chat ID</label>
      <input type="text" id="set-tg-chat" value="${esc(s.telegramChatId || '')}" placeholder="848374552">
      <div class="adm-actions">
        <button class="btn btn-xs btn-primary" onclick="saveTelegramSettings()">Save Telegram Settings</button>
      </div>
    </div>

    <div class="adm-card">
      <h3>⚙️ Photos & Videos Limits</h3>
      <label class="adm-time">Max photos per post (1–10)</label>
      <input type="number" id="set-mi" min="1" max="10" value="${s.maxImages || 2}">
      <label class="adm-time">Photo compression target (MB, 0.2–10)</label>
      <input type="number" id="set-mb" min="0.2" max="10" step="0.1" value="${s.maxImageMB || 1}">

      <label class="adm-time" style="margin-top:8px">Max videos per post (1–4)</label>
      <input type="number" id="set-mv" min="1" max="4" value="${s.maxVideos || 1}">
      <label class="adm-time">Max video size after compression (MB, 0.2–50)</label>
      <input type="number" id="set-vmb" min="0.2" max="50" step="0.1" value="${s.maxVideoMB || 5}">
      <label class="adm-time">Max short-video length (seconds, 3–180)</label>
      <input type="number" id="set-vsec" min="3" max="180" value="${s.maxVideoSec || 60}">

      <div class="adm-actions">
        <button class="btn btn-xs btn-primary" onclick="saveLimits()">Save limits</button>
      </div>
    </div>

    <div class="adm-card">
      <h3>📢 Full Announcement</h3>
      <textarea id="announce-text" placeholder="Write announcement...">${esc(s.announcement || '')}</textarea>
      <div class="adm-actions">
        <button class="btn btn-xs btn-primary" onclick="sendAnnouncementToAll()">Send to all users</button>
        <button class="btn btn-xs btn-danger" onclick="clearAnnouncement()">Clear</button>
      </div>
    </div>
  `;
}

function saveLimits() {
  const mi = parseInt(document.getElementById('set-mi')?.value, 10);
  const mb = parseFloat(document.getElementById('set-mb')?.value);
  const mv = parseInt(document.getElementById('set-mv')?.value, 10);
  const vmb = parseFloat(document.getElementById('set-vmb')?.value);
  const vsec = parseInt(document.getElementById('set-vsec')?.value, 10);

  if (!isNaN(mi) && mi >= 1 && mi <= 10) db.settings.maxImages = mi;
  if (!isNaN(mb) && mb >= 0.2 && mb <= 10) db.settings.maxImageMB = mb;
  if (!isNaN(mv) && mv >= 1 && mv <= 4) db.settings.maxVideos = mv;
  if (!isNaN(vmb) && vmb >= 0.2 && vmb <= 50) db.settings.maxVideoMB = vmb;
  if (!isNaN(vsec) && vsec >= 3 && vsec <= 180) db.settings.maxVideoSec = vsec;

  apiSave(['settings'], true);
  toast('Photo & video limits saved 🌸');
  renderAdminTab();
}

function saveTelegramSettings() {
  const token = document.getElementById('set-tg-token')?.value.trim() || '';
  const chatId = document.getElementById('set-tg-chat')?.value.trim() || '';
  if (!token || !chatId) return toast('Enter both Bot Token and Chat ID');

  db.settings.telegramToken = token;
  db.settings.telegramChatId = chatId;
  state.tgConfigured = true;
  apiSave(['settings'], true);
  toast('Telegram settings saved 🌸');
}
function saveFounderCreds() {
  const u = document.getElementById('set-su').value.trim();
  const p = document.getElementById('set-sp').value;
  if (!u || !p) return toast('Both fields required');
  db.settings.superUser = u;
  db.settings.superPass = p;
  apiSave(['settings'], true);
  toast('Founder credentials updated');
}

function saveMasterPass() {
  const p = document.getElementById('set-ap').value;
  if (!p) return toast('Password required');
  db.settings.adminPass = p;
  apiSave(['settings'], true);
  toast('Master admin password updated');
}
function saveTelegramSettings() {
  const token = document.getElementById('set-tg-token')?.value.trim() || '';
  const chatId = document.getElementById('set-tg-chat')?.value.trim() || '';
  if (!token || !chatId) return toast('Enter both Bot Token and Chat ID');

  db.settings.telegramToken = token;
  db.settings.telegramChatId = chatId;
  state.tgConfigured = true;
  apiSave(['settings'], true);
  toast('Telegram settings saved 🌸');
}

function saveLimits() {
  const mi = parseInt(document.getElementById('set-mi')?.value, 10);
  const mb = parseFloat(document.getElementById('set-mb')?.value);
  const mv = parseInt(document.getElementById('set-mv')?.value, 10);
  const vmb = parseFloat(document.getElementById('set-vmb')?.value);
  const vsec = parseInt(document.getElementById('set-vsec')?.value, 10);

  if (!isNaN(mi) && mi >= 1 && mi <= 10) db.settings.maxImages = mi;
  if (!isNaN(mb) && mb >= 0.2 && mb <= 10) db.settings.maxImageMB = mb;
  if (!isNaN(mv) && mv >= 1 && mv <= 4) db.settings.maxVideos = mv;
  if (!isNaN(vmb) && vmb >= 0.2 && vmb <= 50) db.settings.maxVideoMB = vmb;
  if (!isNaN(vsec) && vsec >= 3 && vsec <= 180) db.settings.maxVideoSec = vsec;

  apiSave(['settings'], true);
  toast('Photo & video limits saved 🌸');
  renderAdminTab();
}

function isTypingIn(containerId) {
  const ae = document.activeElement;
  if (!ae) return false;
  const isField = ae.tagName === 'TEXTAREA' ||
    (ae.tagName === 'INPUT' && !['checkbox', 'radio', 'file', 'button', 'submit'].includes(ae.type));
  if (!isField) return false;
  const cont = document.getElementById(containerId);
  return !!(cont && cont.contains(ae));
}

async function pollTick() {
  if (document.hidden) return;
  if (polling || (!state.user && !state.admin)) return;
  polling = true;
  try {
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

    const currentFeedSnap = JSON.stringify((Array.isArray(db.posts) ? db.posts : []).filter(p => p && !p.hidden));

    if (state.user) {
      if (state.activeSection === 'feed' && !isTypingIn('posts-container')) {
        const anyVideoPlaying = Array.from(document.querySelectorAll('#posts-container video'))
          .some(v => !v.paused && !v.ended);
        if (currentFeedSnap !== lastFeedSnap && !anyVideoPlaying) {
          renderFeed();
        }
      }
      if (state.activeSection === 'inbox') {
        if (state.chatWith) renderMessages();
        else renderConversations();
      }
      if (state.activeSection === 'friends' && !isTypingIn('friends')) renderFriends();
      if (state.activeSection === 'profile') renderProfile();
    }

    const panel = document.getElementById('admin-panel');
if (state.admin && panel && !panel.classList.contains('hidden') && adminTab !== 'settings' && !isTypingIn('panel-body')) {
  renderAdminTab();
}
  } finally {
    polling = false;
  }
}

function boot() {
  injectAdminCSS();

  ['logo-auth', 'logo-main'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('click', onLogoTap);
    el.addEventListener('touchend', e => { e.preventDefault(); onLogoTap(e); }, { passive: false });
  });

  document.getElementById('theme-btn')?.addEventListener('click', toggleTheme);
  document.getElementById('share-btn')?.addEventListener('click', shareApp);
  document.getElementById('lock-btn')?.addEventListener('click', openAdminLogin);
  document.getElementById('bell-btn')?.addEventListener('click', openNotifications);
  document.getElementById('online-btn')?.addEventListener('click', showOnline);
  document.getElementById('post-images')?.addEventListener('change', onPostImages);
  document.getElementById('post-videos')?.addEventListener('change', onPostVideos);
  document.getElementById('profile-upload')?.addEventListener('change', onProfileUpload);
  document.getElementById('add-friend-input')?.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); addFriend(); }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); });

  const cached = getCachedUsers();
  if (Object.keys(db.users).length === 0 && Object.keys(cached).length) db.users = cached;
  applyTheme(db.settings.theme || 'light');

  const savedUser = getSession();
  const savedAdmin = getAdminSession();

  if (savedAdmin && savedAdmin.type && savedAdmin.username) {
    state.admin = savedAdmin;
    if (savedUser && db.users[savedUser]) state.user = savedUser;
    document.getElementById('auth-screen').classList.add('hidden');
    document.getElementById('app').classList.add('hidden');
    document.getElementById('admin-panel').classList.remove('hidden');
    renderAdminPanel();
  } else if (savedUser) {
    state.user = savedUser;
    enterApp();
  } else {
    refreshBadges();
  }
fetch('/api/tg-status', { headers: { 'Accept': 'application/json' } })
  .then(r => r.json())
  .then(d => { state.tgConfigured = !!(d && d.configured); })
  .catch(() => { state.tgConfigured = false; });

  apiLoad().then(() => {
    cacheUsers();
    if (savedUser && !state.admin) {
      if (db.users[savedUser] && db.users[savedUser].banned && state.online) {
        clearSession();
        state.user = null;
        document.getElementById('app').classList.add('hidden');
        document.getElementById('auth-screen').classList.remove('hidden');
        toast('Your account has been suspended');
      } else if (db.users[savedUser]) {
        if (!state.user) { state.user = savedUser; enterApp(); }
        else {
          renderHeaderAvatar();
          refreshBadges();
          loadAnnouncement();
          if (state.activeSection === 'feed') renderFeed();
          if (state.activeSection === 'profile') renderProfile();
        }
      }
    }
    setInterval(pollTick, 2500);
    setInterval(() => { if (state.user || state.admin) beat(); }, 12000);
  });
}

boot();