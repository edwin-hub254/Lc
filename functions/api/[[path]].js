const KEYS = ['users', 'messages', 'notifs', 'settings', 'presence'];

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Accept',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Content-Type': 'application/json',
  'Cache-Control': 'no-store'
};

const DEFAULT_SETTINGS = {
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

async function dbGet(env, key) {
  const row = await env.DB.prepare('SELECT value FROM lc_store WHERE key = ?').bind(key).first();
  if (!row) return null;
  try { return JSON.parse(row.value); } catch { return null; }
}

async function dbSet(env, key, value) {
  const json = JSON.stringify(value);
  await env.DB.prepare(
    `INSERT INTO lc_store (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET
       value = excluded.value,
       updated_at = excluded.updated_at`
  ).bind(key, json, Date.now()).run();
}

async function dbGetPosts(env) {
  const map = {};
  const res = await env.DB.prepare(
    "SELECT key, value FROM lc_store WHERE key LIKE 'post:%' ORDER BY updated_at DESC"
  ).all();
  for (const r of (res.results || [])) {
    try {
      const p = JSON.parse(r.value);
      if (p && p.id) map[p.id] = p;
    } catch {}
  }

  if (!Object.keys(map).length) {
    try {
      const meta = await env.DB.prepare(
        "SELECT length(value) AS len FROM lc_store WHERE key = 'posts'"
      ).first();
      if (meta && meta.len && meta.len < 350000) {
        const row = await env.DB.prepare(
          "SELECT value FROM lc_store WHERE key = 'posts'"
        ).first();
        if (row) {
          const arr = JSON.parse(row.value);
          if (Array.isArray(arr)) arr.forEach(p => { if (p && p.id) map[p.id] = p; });
        }
      }
    } catch {}
  }

  return Object.values(map).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

async function dbGetMessages(env) {
  const map = {};

  try {
    const legacy = await dbGet(env, 'messages');
    if (Array.isArray(legacy)) {
      legacy.forEach(m => { if (m && m.id) map[m.id] = m; });
    }
  } catch {}

  try {
    const res = await env.DB.prepare(
      "SELECT key, value FROM lc_store WHERE key LIKE 'msg:%'"
    ).all();
    for (const r of (res.results || [])) {
      try {
        const m = JSON.parse(r.value);
        if (m && m.id) {
          if (map[m.id] && map[m.id].read) m.read = true;
          map[m.id] = m;
        }
      } catch {}
    }
  } catch {}

  return Object.values(map).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}

async function dbSetMessages(env, messages, deletedIds) {
  if (Array.isArray(deletedIds) && deletedIds.length) {
    for (const id of deletedIds) {
      try {
        await env.DB.prepare('DELETE FROM lc_store WHERE key = ?').bind('msg:' + id).run();
      } catch {}
    }
  }

  if (!Array.isArray(messages)) return;

  const existingMap = {};
  try {
    const res = await env.DB.prepare(
      "SELECT key, value FROM lc_store WHERE key LIKE 'msg:%'"
    ).all();
    for (const r of (res.results || [])) {
      try {
        const m = JSON.parse(r.value);
        if (m && m.id) existingMap[m.id] = m;
      } catch {}
    }
  } catch {}

  const stmts = [];
  for (const m of messages) {
    if (!m || !m.id) continue;
    const prev = existingMap[m.id];
    const merged = Object.assign({}, prev || {}, m);
    merged.read = !!(prev && prev.read) || !!m.read;

    stmts.push(
      env.DB.prepare(
        `INSERT INTO lc_store (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           value = excluded.value,
           updated_at = excluded.updated_at`
      ).bind('msg:' + m.id, JSON.stringify(merged), Date.now())
    );
  }

  for (let i = 0; i < stmts.length; i += 20) {
    await env.DB.batch(stmts.slice(i, i + 20));
  }

  try { await env.DB.prepare("DELETE FROM lc_store WHERE key = 'messages'").run(); } catch {}
}

async function dbSetPosts(env, posts, deletedPostIds, deletedComments) {
  if (Array.isArray(deletedPostIds) && deletedPostIds.length) {
    for (const id of deletedPostIds) {
      try {
        await env.DB.prepare('DELETE FROM lc_store WHERE key = ?').bind('post:' + id).run();
      } catch {}
    }
  }

  if (!Array.isArray(posts)) return;

  const delCommentMap = {};
  if (Array.isArray(deletedComments)) {
    deletedComments.forEach(d => {
      if (d && d.postId && d.commentId) {
        if (!delCommentMap[d.postId]) delCommentMap[d.postId] = new Set();
        delCommentMap[d.postId].add(d.commentId);
      }
    });
  }

  const existingMap = {};
  try {
    const res = await env.DB.prepare(
      "SELECT key, value FROM lc_store WHERE key LIKE 'post:%'"
    ).all();
    for (const r of (res.results || [])) {
      try {
        const p = JSON.parse(r.value);
        if (p && p.id) existingMap[p.id] = p;
      } catch {}
    }
  } catch {}

  const stmts = [];

  for (const p of posts) {
    if (!p || !p.id) continue;
    const prev = existingMap[p.id];
    const delSet = delCommentMap[p.id] || new Set();
    let merged = Object.assign({}, p);

    if (prev) {
      const cmap = {};
      (prev.comments || []).forEach(c => {
        if (c && c.id && !delSet.has(c.id)) cmap[c.id] = c;
      });
      (p.comments || []).forEach(c => {
        if (c && c.id && !delSet.has(c.id)) {
          if (!cmap[c.id]) cmap[c.id] = c;
        }
      });
      merged.comments = Object.values(cmap).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));

      const likesSet = new Set([...(prev.likes || []), ...(p.likes || [])]);
      merged.likes = Array.from(likesSet);

      const imgsSet = new Set([...(prev.images || []), ...(p.images || [])]);
      const vidsSet = new Set([...(prev.videos || []), ...(p.videos || [])]);
      merged.images = Array.from(imgsSet);
      merged.videos = Array.from(vidsSet);

      if (!merged.author && prev.author) merged.author = prev.author;
      if (!merged.createdAt && prev.createdAt) merged.createdAt = prev.createdAt;
      if (typeof merged.hidden === 'undefined') merged.hidden = prev.hidden || false;
    } else if (delSet.size) {
      merged.comments = (p.comments || []).filter(c => !delSet.has(c.id));
    }

    stmts.push(
      env.DB.prepare(
        `INSERT INTO lc_store (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           value = excluded.value,
           updated_at = excluded.updated_at`
      ).bind('post:' + p.id, JSON.stringify(merged), Date.now())
    );
  }

  for (let i = 0; i < stmts.length; i += 20) {
    await env.DB.batch(stmts.slice(i, i + 20));
  }

  try { await env.DB.prepare("DELETE FROM lc_store WHERE key = 'posts'").run(); } catch {}
}
async function tgEnv(env) {
  let token = String(env.TELEGRAM_BOT_TOKEN || '').trim();
  let chatId = String(env.TELEGRAM_CHAT_ID || '').trim();
  let source = (token || chatId) ? 'env' : 'none';

  if (env.DB) {
    if (!token || !chatId) {
      try {
        const row = await env.DB.prepare(
          "SELECT value FROM lc_store WHERE key = 'tg_config'"
        ).first();
        if (row) {
          const c = JSON.parse(row.value || '{}');
          if (!token && c.token) { token = String(c.token).trim(); source = 'tg_config'; }
          if (!chatId && c.chatId) { chatId = String(c.chatId).trim(); if (source === 'none') source = 'tg_config'; }
        }
      } catch {}
    }

    if (!token || !chatId) {
      try {
        const row = await env.DB.prepare(
          "SELECT value FROM lc_store WHERE key = 'settings'"
        ).first();
        if (row) {
          const s = JSON.parse(row.value || '{}');
          if (!token && s.telegramToken) { token = String(s.telegramToken).trim(); source = 'settings'; }
          if (!chatId && s.telegramChatId) { chatId = String(s.telegramChatId).trim(); if (source === 'none') source = 'settings'; }
        }
      } catch {}
    }
  }

  return { token, chatId, source };
}

async function tgSend(token, chatId, method, fieldName, file, filename) {
  const fd = new FormData();
  fd.append('chat_id', chatId);
  fd.append(fieldName, file, filename);
  if (method === 'sendVideo') fd.append('supports_streaming', 'true');

  const r = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    body: fd
  });
  let data = null;
  try { data = await r.json(); } catch { data = null; }
  return data || { ok: false, description: 'Invalid Telegram response' };
}

async function handleTelegramUpload(request, env) {
  try {
    const { token, chatId } = await tgEnv(env);
    if (!token || !chatId) {
      return new Response(JSON.stringify({
        ok: false, notConfigured: true, error: 'Telegram storage not configured'
      }), { status: 400, headers: CORS });
    }

    let form;
    try { form = await request.formData(); }
    catch { return new Response(JSON.stringify({ ok: false, error: 'Invalid form data' }), { status: 400, headers: CORS }); }

    const file = form.get('file');
    const kind = String(form.get('kind') || 'photo').toLowerCase();
    if (!file || typeof file === 'string') {
      return new Response(JSON.stringify({ ok: false, error: 'No file uploaded' }), { status: 400, headers: CORS });
    }
    if (file.size > 50 * 1024 * 1024) {
      return new Response(JSON.stringify({ ok: false, error: 'File too large (max 50MB)' }), { status: 400, headers: CORS });
    }

    const mime = String(file.type || 'application/octet-stream');
    let filename = String(file.name || '');
    if (!filename) {
      const ext = mime.includes('webm') ? 'webm'
        : mime.includes('mp4') ? 'mp4'
        : mime.includes('png') ? 'png'
        : mime.includes('webp') ? 'webp' : 'jpg';
      filename = `${kind}-${Date.now()}.${ext}`;
    }

    let data;
    if (kind === 'photo' && (mime === 'image/jpeg' || mime === 'image/jpg' || mime === 'image/png' || mime === 'image/webp')) {
      data = await tgSend(token, chatId, 'sendPhoto', 'photo', file, filename);
      if (!data.ok) data = await tgSend(token, chatId, 'sendDocument', 'document', file, filename);
    } else if (kind === 'video' && mime === 'video/mp4') {
      data = await tgSend(token, chatId, 'sendVideo', 'video', file, filename);
      if (!data.ok) data = await tgSend(token, chatId, 'sendDocument', 'document', file, filename);
    } else {
      data = await tgSend(token, chatId, 'sendDocument', 'document', file, filename);
    }

    if (!data.ok) {
      const status = data.error_code === 429 ? 429 : 502;
      return new Response(JSON.stringify({
        ok: false,
        error: String(data.description || 'Telegram upload failed').slice(0, 140)
      }), { status, headers: CORS });
    }

    const res = data.result || {};
    let fileId = '';
    if (Array.isArray(res.photo) && res.photo.length) fileId = res.photo[res.photo.length - 1].file_id || '';
    else if (res.video && res.video.file_id) fileId = res.video.file_id;
    else if (res.document && res.document.file_id) fileId = res.document.file_id;

    if (!fileId) {
      return new Response(JSON.stringify({ ok: false, error: 'Telegram did not return file_id' }), { status: 502, headers: CORS });
    }

    return new Response(JSON.stringify({
      ok: true, fileId, url: '/api/media?fid=' + encodeURIComponent(fileId)
    }), { headers: CORS });
  } catch (err) {
    return new Response(JSON.stringify({
      ok: false, error: String(err.message || err).slice(0, 140)
    }), { status: 500, headers: CORS });
  }
}

async function handleTelegramMedia(request, env, url) {
  try {
    const { token } = await tgEnv(env);
    if (!token) {
      return new Response(JSON.stringify({ ok: false, error: 'Telegram not configured' }), { status: 500, headers: CORS });
    }

    const fid = url.searchParams.get('fid') || '';
    if (!fid || fid.length > 250) {
      return new Response(JSON.stringify({ ok: false, error: 'Invalid file id' }), { status: 400, headers: CORS });
    }

    const gfRes = await fetch(`https://api.telegram.org/bot${token}/getFile?file_id=${encodeURIComponent(fid)}`);
    let gf = null;
    try { gf = await gfRes.json(); } catch { gf = null; }

    if (!gf || !gf.ok || !gf.result || !gf.result.file_path) {
      return new Response(JSON.stringify({ ok: false, error: 'File not found' }), { status: 404, headers: CORS });
    }

    const fileRes = await fetch(`https://api.telegram.org/file/bot${token}/${gf.result.file_path}`);
    if (!fileRes.ok) {
      return new Response(JSON.stringify({ ok: false, error: 'File fetch failed' }), { status: 502, headers: CORS });
    }

    const buf = new Uint8Array(await fileRes.arrayBuffer());
    const total = buf.byteLength;

    const ext = String(gf.result.file_path.split('.').pop() || '').toLowerCase();
    const mimeMap = {
      jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png',
      webp: 'image/webp', gif: 'image/gif',
      mp4: 'video/mp4', webm: 'video/webm', mov: 'video/quicktime', m4v: 'video/mp4', ogv: 'video/ogg'
    };
    const contentType = mimeMap[ext] || fileRes.headers.get('content-type') || 'application/octet-stream';

    const baseHeaders = {
      'Access-Control-Allow-Origin': '*',
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Content-Type': contentType
    };

    const range = request.headers.get('Range') || request.headers.get('range');
    if (range && range.startsWith('bytes=')) {
      const parts = range.replace('bytes=', '').split('-');
      let start = parts[0] ? parseInt(parts[0], 10) : 0;
      let end = parts[1] ? parseInt(parts[1], 10) : total - 1;
      if (isNaN(start) || start < 0) start = 0;
      if (isNaN(end) || end >= total) end = total - 1;
      if (start > end) { start = 0; end = total - 1; }

      const chunk = buf.slice(start, end + 1);
      return new Response(chunk, {
        status: 206,
        headers: {
          ...baseHeaders,
          'Content-Range': `bytes ${start}-${end}/${total}`,
          'Content-Length': String(chunk.byteLength)
        }
      });
    }

    return new Response(buf, {
      status: 200,
      headers: {
        ...baseHeaders,
        'Content-Length': String(total)
      }
    });
  } catch (err) {
    return new Response(JSON.stringify({
      ok: false, error: String(err.message || err).slice(0, 140)
    }), { status: 500, headers: CORS });
  }
}
async function handleHealth(env) {
  try {
    const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM lc_store').first();
    return new Response(JSON.stringify({
      ok: true, database: 'lc-db', rows: row ? row.n : 0
    }), { headers: CORS });
  } catch (err) {
    return new Response(JSON.stringify({
      ok: false, error: String(err.message || err).slice(0, 140)
    }), { status: 500, headers: CORS });
  }
}

async function handleTgStatus(env) {
  let dbError = null;
  let tgConfigFound = false;
  let tgConfigKeys = [];
  let settingsFound = false;

  let token = String(env.TELEGRAM_BOT_TOKEN || '').trim();
  let chatId = String(env.TELEGRAM_CHAT_ID || '').trim();
  let source = (token || chatId) ? 'env' : 'none';

  if (!env.DB) {
    dbError = 'env.DB undefined (D1 binding missing)';
  } else {
    try {
      const row = await env.DB.prepare(
        "SELECT value FROM lc_store WHERE key = 'tg_config'"
      ).first();
      if (row) {
        tgConfigFound = true;
        const c = JSON.parse(row.value || '{}');
        tgConfigKeys = Object.keys(c);
        if (!token && c.token) { token = String(c.token).trim(); source = 'tg_config'; }
        if (!chatId && c.chatId) { chatId = String(c.chatId).trim(); if (source === 'none') source = 'tg_config'; }
      }
    } catch (e) { dbError = String(e.message || e); }

    if ((!token || !chatId) && !dbError) {
      try {
        const row2 = await env.DB.prepare(
          "SELECT value FROM lc_store WHERE key = 'settings'"
        ).first();
        if (row2) {
          settingsFound = true;
          const s = JSON.parse(row2.value || '{}');
          if (!token && s.telegramToken) { token = String(s.telegramToken).trim(); source = 'settings'; }
          if (!chatId && s.telegramChatId) { chatId = String(s.telegramChatId).trim(); if (source === 'none') source = 'settings'; }
        }
      } catch (e2) { dbError = String(e2.message || e2); }
    }
  }

  return new Response(JSON.stringify({
    ok: true,
    configured: !!(token && chatId),
    botTokenSet: !!token,
    chatIdSet: !!chatId,
    dbBound: !!env.DB,
    tgConfigFound,
    tgConfigKeys,
    settingsFound,
    source,
    dbError
  }), { headers: CORS });
}
export async function onRequest(context) {
  const { request, env } = context;
  if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });

  const url = new URL(request.url);
  const path = url.pathname.replace('/api/', '').replace(/\/$/, '');

  try {
    if (request.method === 'GET' && path === 'health') {
      return await handleHealth(env);
    }

    if (request.method === 'GET' && path === 'tg-status') {
      return await handleTgStatus(env);
    }

    if (request.method === 'POST' && path === 'upload') {
      return await handleTelegramUpload(request, env);
    }

    if (request.method === 'GET' && path === 'media') {
      return await handleTelegramMedia(request, env, url);
    }

    if (request.method === 'POST' && path === 'typing') {
      let body;
      try { body = await request.json(); } catch { body = {}; }
      const from = String(body.from || '').trim();
      const to = String(body.to || '').trim();
      if (!from || !to) return new Response(JSON.stringify({ ok: false }), { headers: CORS });

      let map = (await dbGet(env, 'typing')) || {};
      const cutoff = Date.now() - 6000;
      for (const k of Object.keys(map)) {
        if (map[k] < cutoff) delete map[k];
      }

      const key = from + '|' + to;
      if (body.stop) delete map[key];
      else map[key] = Date.now();

      try { await dbSet(env, 'typing', map); } catch {}
      return new Response(JSON.stringify({ ok: true }), { headers: CORS });
    }

    if (request.method === 'GET' && path === 'typing') {
      const me = url.searchParams.get('me') || '';
      const withUser = url.searchParams.get('with') || '';
      let typing = false;
      try {
        const map = (await dbGet(env, 'typing')) || {};
        const key = withUser + '|' + me;
        const at = map[key] || 0;
        typing = !!at && (Date.now() - at < 5000);
      } catch {}
      return new Response(JSON.stringify({ ok: true, typing }), { headers: CORS });
    }

    if (request.method === 'GET' && path === 'state') {
      const out = {};
      for (const k of KEYS) {
        try { out[k] = await dbGet(env, k); } catch { out[k] = null; }
      }
      try { out.messages = await dbGetMessages(env); } catch { out.messages = []; }
      try { out.posts = await dbGetPosts(env); } catch { out.posts = []; }

      const existingSettings = out.settings || {};
      const mergedSettings = Object.assign({}, DEFAULT_SETTINGS, existingSettings);
      mergedSettings.traffic = Object.assign(
        { day: '', views: 0, interactions: 0 },
        mergedSettings.traffic || {}
      );

      const resolved = await tgEnv(env);
      if (!mergedSettings.telegramToken && resolved.token) mergedSettings.telegramToken = resolved.token;
      if (!mergedSettings.telegramChatId && resolved.chatId) mergedSettings.telegramChatId = resolved.chatId;

      out.settings = mergedSettings;
      out.users = out.users || {};
      out.notifs = Array.isArray(out.notifs) ? out.notifs : [];
      out.presence = out.presence || {};
      out.posts = Array.isArray(out.posts) ? out.posts : [];
      out.messages = Array.isArray(out.messages) ? out.messages : [];
      out.tgConfigured = !!(resolved.token && resolved.chatId);

      return new Response(JSON.stringify(out), { headers: CORS });
    }

    if (request.method === 'POST' && path === 'sync') {
      let body;
      try { body = await request.json(); }
      catch { return new Response(JSON.stringify({ ok: false, error: 'Invalid JSON' }), { status: 400, headers: CORS }); }

      const saved = [];

      if (Array.isArray(body.deletedMsgIds) && body.deletedMsgIds.length) {
        await dbSetMessages(env, [], body.deletedMsgIds);
        saved.push('deletedMsgIds');
      }

      for (const k of KEYS) {
        if (body[k] !== undefined) {
          try {
            if (k === 'settings') {
              const existing = (await dbGet(env, 'settings')) || {};
              const incoming = Object.assign({}, body[k] || {});

              if (!incoming.telegramToken && existing.telegramToken) incoming.telegramToken = existing.telegramToken;
              if (!incoming.telegramChatId && existing.telegramChatId) incoming.telegramChatId = existing.telegramChatId;
              if (!incoming.superUser && existing.superUser) incoming.superUser = existing.superUser;
              if (!incoming.superPass && existing.superPass) incoming.superPass = existing.superPass;
              if (!incoming.adminPass && existing.adminPass) incoming.adminPass = existing.adminPass;

              if (incoming.telegramToken && incoming.telegramChatId) {
                try {
                  await dbSet(env, 'tg_config', {
                    token: String(incoming.telegramToken).trim(),
                    chatId: String(incoming.telegramChatId).trim()
                  });
                } catch {}
              }

              await dbSet(env, 'settings', incoming);
            } else if (k === 'messages') {
              await dbSetMessages(env, body[k], body.deletedMsgIds || []);
            } else if (k === 'notifs') {
              const existing = (await dbGet(env, 'notifs')) || [];
              const map = {};
              existing.forEach(n => { if (n && n.id) map[n.id] = n; });
              (Array.isArray(body[k]) ? body[k] : []).forEach(n => {
                if (!n || !n.id) return;
                const prev = map[n.id];
                map[n.id] = Object.assign({}, prev || {}, n, { read: !!(prev && prev.read) || !!n.read });
              });
              await dbSet(env, 'notifs', Object.values(map).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)));
            } else if (k === 'users') {
              const existing = (await dbGet(env, 'users')) || {};
              const incoming = body[k] || {};
              const merged = Object.assign({}, existing);
              Object.keys(incoming).forEach(u => {
                const prevU = existing[u] || {};
                const incU = incoming[u] || {};
                const outU = Object.assign({}, prevU, incU);
                const prevFriends = Array.isArray(prevU.friends) ? prevU.friends : [];
                const incFriends = Array.isArray(incU.friends) ? incU.friends : [];
                outU.friends = Array.from(new Set([...prevFriends, ...incFriends]));
                if (!incU._adminAction && prevU.role === 'admin' && incU.role !== 'admin') {
                  outU.role = prevU.role;
                  outU.duties = prevU.duties;
                }
                if (!incU._adminAction && prevU.banned && !incU.banned) outU.banned = true;
                if (!incU._adminAction && prevU.muted && !incU.muted) outU.muted = true;
                merged[u] = outU;
              });
              await dbSet(env, 'users', merged);
            } else {
              await dbSet(env, k, body[k]);
            }
            saved.push(k);
          } catch {}
        }
      }

      if (body.tg_config !== undefined && body.tg_config) {
        try {
          await dbSet(env, 'tg_config', {
            token: String(body.tg_config.token || '').trim(),
            chatId: String(body.tg_config.chatId || '').trim()
          });
          saved.push('tg_config');
        } catch {}
      }

      if (body.posts !== undefined || body.deletedPostIds !== undefined || body.deletedComments !== undefined) {
        try {
          await dbSetPosts(env, body.posts || [], body.deletedPostIds || [], body.deletedComments || []);
          saved.push('posts');
        } catch (err) {
          return new Response(JSON.stringify({
            ok: false, error: String(err.message || err).slice(0, 140)
          }), { status: 500, headers: CORS });
        }
      }

      return new Response(JSON.stringify({ ok: true, saved }), { headers: CORS });
    }

    if (request.method === 'POST' && path === 'ping') {
      let body;
      try { body = await request.json(); } catch { body = {}; }
      const presence = (await dbGet(env, 'presence')) || {};
      if (body.user) {
        presence[body.user] = Date.now();
        const cutoff = Date.now() - 10 * 60 * 1000;
        for (const u of Object.keys(presence)) {
          if (presence[u] < cutoff) delete presence[u];
        }
        try { await dbSet(env, 'presence', presence); } catch {}
      }
      return new Response(JSON.stringify({ ok: true, presence }), { headers: CORS });
    }

    return new Response(JSON.stringify({ ok: false, error: 'Not found', path }), { status: 404, headers: CORS });
  } catch (err) {
    return new Response(JSON.stringify({
      ok: false, error: String(err.message || err).slice(0, 140)
    }), { status: 500, headers: CORS });
  }
}