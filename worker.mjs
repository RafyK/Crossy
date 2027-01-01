/**
 * Crossy Heroes — Cloudflare Worker
 * Serves static game assets from env.ASSETS and global high scores via env.SCORES KV.
 */

const KV_KEY = 'leaderboard_v1';
const MAX_SCORES = 200;

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

function normalizeScores(list) {
  if (!Array.isArray(list)) return [];
  const byId = new Map();
  for (const x of list) {
    if (!x || typeof x.username !== 'string') continue;
    const username = x.username.trim().slice(0, 18);
    if (!username) continue;
    const score = Math.max(0, Math.min(999999, Math.floor(Number(x.score) || 0)));
    const id = String(x.id || `${username}_${score}_${x.ts || Date.now()}`).slice(0, 64);
    byId.set(id, {
      id,
      username,
      score,
      charId: String(x.charId || 'dad').slice(0, 32),
      charName: String(x.charName || 'Hero').slice(0, 24),
      ts: Number(x.ts || Date.now()),
    });
  }
  const out = Array.from(byId.values());
  out.sort((a, b) => (b.score - a.score) || (b.ts - a.ts));
  return out.slice(0, MAX_SCORES);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/scores') {
      if (!env.SCORES) {
        return jsonResponse({ scores: [] });
      }

      if (request.method === 'GET') {
        const raw = await env.SCORES.get(KV_KEY);
        const scores = normalizeScores(raw ? JSON.parse(raw) : []);
        return jsonResponse({ scores });
      }

      if (request.method === 'POST') {
        let body;
        try {
          body = await request.json();
        } catch {
          return jsonResponse({ error: 'Invalid JSON' }, 400);
        }
        const username = String(body?.username || '').trim().slice(0, 18);
        if (!username) {
          return jsonResponse({ error: 'Username is required' }, 400);
        }
        const entry = {
          id: String(body?.id || `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`),
          username,
          score: Math.max(0, Math.min(999999, Math.floor(Number(body?.score) || 0))),
          charId: String(body?.charId || 'dad').slice(0, 32),
          charName: String(body?.charName || 'Hero').slice(0, 24),
          ts: Number(body?.ts || Date.now()),
        };

        const raw = await env.SCORES.get(KV_KEY);
        const current = normalizeScores(raw ? JSON.parse(raw) : []);
        const updated = normalizeScores([entry, ...current]);
        await env.SCORES.put(KV_KEY, JSON.stringify(updated));
        return jsonResponse({ ok: true, entry, scores: updated }, 201);
      }

      return jsonResponse({ error: 'Method not allowed' }, 405);
    }

    return env.ASSETS.fetch(request);
  },
};
