async function dbSetPosts(env, posts) {
  if (!Array.isArray(posts)) posts = [];

  const stmts = [];
  const keep = new Set();

  for (const p of posts) {
    if (!p || !p.id) continue;
    keep.add(p.id);
    const json = JSON.stringify(p);
    stmts.push(
      env.DB.prepare(
        `INSERT INTO lc_store (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET
           value = excluded.value,
           updated_at = excluded.updated_at`
      ).bind('post:' + p.id, json, Date.now())
    );
  }

  if (stmts.length) {
    // Save in batches to avoid per-statement CPU/round-trip overhead
    for (let i = 0; i < stmts.length; i += 10) {
      await env.DB.batch(stmts.slice(i, i + 10));
    }
  }

  // Only scan for deleted posts occasionally when list looks smaller
  if (posts.length <= 50) {
    const existing = await env.DB.prepare(
      "SELECT key FROM lc_store WHERE key LIKE 'post:%'"
    ).all();
    const delStmts = [];
    for (const r of (existing.results || [])) {
      const id = r.key.slice(5);
      if (!keep.has(id)) {
        delStmts.push(env.DB.prepare('DELETE FROM lc_store WHERE key = ?').bind(r.key));
      }
    }
    if (delStmts.length) await env.DB.batch(delStmts);
  }

  await env.DB.prepare("DELETE FROM lc_store WHERE key = 'posts'").run();
}