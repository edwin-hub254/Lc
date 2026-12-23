const KEYS = ['users', 'messages', 'notifs', 'settings', 'presence'];

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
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
  maxVideoMB: 0.5,
  maxVideos: 1,
  maxVideoSec: 12,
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
  const legacy = await dbGet(env, 'posts');
  const res = await env.DB.prepare(
    "SELECT key, value FROM lc_store WHERE key LIKE 'post:%' ORDER BY updated_at DESC"
  ).all();
  const map = {};
  (res.results || []).forEach(r => {
    try {
      const p = JSON.parse(r.value);
      if (p && p.id) map[p.id] = p;
    } catch {}
  });
  if (Array.isArray(legacy)) {
    legacy.forEach(p => { if (p && p.id && !map[p.id]) map[p.id] = p; });
  }
  return Object.values(map).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

async function dbSetPosts(env, posts) {
  if (!Array.isArray(posts)) posts = [];
  const keep = new Set(posts.map(p => p && p.id).filter(Boolean));
  for (const p of posts) {
    if (!p || !p.id) continue;
    await dbSet(env, 'post:' + p.id, p);
  }
  const existing = await env.DB.prepare(
    "SELECT key FROM lc_store WHERE key LIKE 'post:%'"
  ).all();
  for (const r of (existing.results || [])) {
    const id = r.key.slice(5);
    if (!keep.has(id)) {
      await env.DB.prepare('DELETE FROM lc_store WHERE key = ?').bind(r.key).run();
    }
  }
  await env.DB.prepare("DELETE FROM lc_store WHERE key = 'posts'").run();
}
export async function onRequest(context) {
  const { request, env } = context;
  if (request.method === 'OPTIONS') return new Response(null, { headers: CORS });

  const url = new URL(request.url);
  const path = url.pathname.replace('/api/', '').replace(/\/$/, '');

  try {
    if (request.method === 'GET' && path === 'health') {
      const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM lc_store').first();
      return new Response(JSON.stringify({
        ok: true, database: 'lc-db', rows: row ? row.n : 0
      }), { headers: CORS });
    }

    if (request.method === 'GET' && path === 'state') {
      const out = {};
      for (const k of KEYS) out[k] = await dbGet(env, k);
      out.posts = await dbGetPosts(env);

      if (!out.settings) {
        out.settings = { ...DEFAULT_SETTINGS };
        await dbSet(env, 'settings', out.settings);
      } else {
        out.settings = { ...DEFAULT_SETTINGS, ...out.settings };
      }
      out.users = out.users || {};
      out.messages = out.messages || [];
      out.notifs = out.notifs || [];
      out.presence = out.presence || {};
      return new Response(JSON.stringify(out), { headers: CORS });
    }

    if (request.method === 'POST' && path === 'sync') {
      const body = await request.json();
      const saved = [];
      for (const k of KEYS) {
        if (body[k] !== undefined) {
          await dbSet(env, k, body[k]);
          saved.push(k);
        }
      }
      if (body.posts !== undefined) {
        await dbSetPosts(env, body.posts);
        saved.push('posts');
      }
      return new Response(JSON.stringify({ ok: true, saved }), { headers: CORS });
    }

    if (request.method === 'POST' && path === 'ping') {
      const body = await request.json();
      const presence = (await dbGet(env, 'presence')) || {};
      if (body.user) {
        presence[body.user] = Date.now();
        const cutoff = Date.now() - 10 * 60 * 1000;
        for (const u of Object.keys(presence)) {
          if (presence[u] < cutoff) delete presence[u];
        }
        await dbSet(env, 'presence', presence);
      }
      return new Response(JSON.stringify({ ok: true, presence }), { headers: CORS });
    }

    return new Response(JSON.stringify({ error: 'Not found', path }), { status: 404, headers: CORS });
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), { status: 500, headers: CORS });
  }
}