/* Symptom Diary reminders: a small Cloudflare Worker that sends the after-meal check-in reminders.
   It knows when to remind and where to send it, nothing else. The phone writes the words when the push arrives.

   GET  /key          the public VAPID key the app subscribes with
   POST /subscribe    sign a device up: { sub } -> { id, token, key }
   POST /schedule     { id, token, sub?, add: [{ r, at }], del: [r] } add or cancel one-off reminders
   POST /test         { id, token, in? } send a test reminder now, or in 1-60 minutes
   POST /unsubscribe  { id, token } forget the device and its reminders
   Every minute, a cron trigger sends whatever is due. */
import { b64u, okEndpoint, sendPush } from './webpush.js';

const MAX_BODY = 8192;
const MAX_PENDING = 30;          // per device
const MAX_DEVICES = 200;
const AHEAD = 6 * 36e5;          // a reminder can be set at most 6 hours ahead
const LATE = 2 * 36e5;           // keep trying for 2 hours after it was due, then drop it
const AGAIN = [1, 2, 5, 10, 15]; // minutes between tries (the last one repeats)
const BATCH = 40;                // free plan: at most 50 outgoing requests per run
const QUIET = 60 * 864e5;        // devices that haven't checked in for 60 days are removed
const RID = /^m:[A-Za-z0-9_-]{4,24}:(30|60)$/;

class Bad extends Error { constructor(status, msg) { super(msg); this.status = status; } }

const vapidOf = env => ({ publicKey: env.VAPID_PUBLIC, privateKey: env.VAPID_PRIVATE, subject: env.VAPID_SUBJECT });
const rand = n => b64u.enc(crypto.getRandomValues(new Uint8Array(n)));
const sha = async s => b64u.enc(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
function same(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let x = 0;
  for (let i = 0; i < a.length; i++) x |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return x === 0;
}

function corsFor(req, env) {
  const origin = req.headers.get('Origin');
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!origin || !allowed.includes(origin)) return null;
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin'
  };
}
const json = (data, status, extra) => new Response(JSON.stringify(data), {
  status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...(extra || {}) }
});

async function readBody(req) {
  if ((+req.headers.get('Content-Length') || 0) > MAX_BODY) throw new Bad(413, 'Too large');
  const text = await req.text();
  if (text.length > MAX_BODY) throw new Bad(413, 'Too large');
  let o = null;
  try { o = JSON.parse(text); } catch (e) { /* below */ }
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Bad(400, 'Bad request');
  return o;
}

function subOf(o, env) {
  const s = o.sub;
  if (!s || typeof s !== 'object' || !okEndpoint(s.endpoint, env.DEV_PUSH_ORIGIN) || !s.keys) throw new Bad(400, 'Bad subscription');
  const { p256dh, auth } = s.keys;
  const key = /^[A-Za-z0-9_-]+=*$/;
  if (typeof p256dh !== 'string' || typeof auth !== 'string' || p256dh.length > 100 || auth.length > 30 || !key.test(p256dh) || !key.test(auth)) throw new Bad(400, 'Bad subscription');
  const pk = b64u.dec(p256dh), au = b64u.dec(auth);
  if (pk.length !== 65 || pk[0] !== 4 || au.length !== 16) throw new Bad(400, 'Bad subscription');
  return { endpoint: s.endpoint, p256dh: b64u.enc(pk), auth: b64u.enc(au) };
}

async function deviceOf(env, o) {
  if (typeof o.id !== 'string' || typeof o.token !== 'string' || o.id.length > 40 || o.token.length > 80) throw new Bad(401, 'Unknown device');
  const d = await env.DB.prepare('SELECT * FROM devices WHERE id = ?').bind(o.id).first();
  if (!d || !same(await sha(o.token), d.token_hash)) throw new Bad(401, 'Unknown device');
  return d;
}
const forgetSt = (env, id) => [
  env.DB.prepare('DELETE FROM pending WHERE device = ?').bind(id),
  env.DB.prepare('DELETE FROM devices WHERE id = ?').bind(id)
];

/* ---------- routes ---------- */
async function subscribe(req, env, o, now) {
  if (env.LIMIT) {
    const { success } = await env.LIMIT.limit({ key: 'sub:' + (req.headers.get('CF-Connecting-IP') || '?') });
    if (!success) throw new Bad(429, 'Too many tries. Wait a minute.');
  }
  const sub = subOf(o, env);
  const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM devices').first('n');
  if (n >= MAX_DEVICES) throw new Bad(503, 'No room for new devices');
  const id = rand(16), token = rand(32);
  const old = await env.DB.prepare('SELECT id FROM devices WHERE endpoint = ?').bind(sub.endpoint).first('id');
  const st = old ? forgetSt(env, old) : [];
  st.push(env.DB.prepare('INSERT INTO devices (id, token_hash, endpoint, p256dh, auth, created, seen) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .bind(id, await sha(token), sub.endpoint, sub.p256dh, sub.auth, now, now));
  await env.DB.batch(st);
  return { id, token, key: env.VAPID_PUBLIC };
}

async function schedule(req, env, o, now) {
  const d = await deviceOf(env, o);
  const add = Array.isArray(o.add) ? o.add : [], del = Array.isArray(o.del) ? o.del : [];
  if (add.length > MAX_PENDING || del.length > 100) throw new Bad(400, 'Too many reminders');
  const st = [];
  const sub = o.sub ? subOf(o, env) : null;
  if (sub && sub.endpoint !== d.endpoint) {
    const other = await env.DB.prepare('SELECT id FROM devices WHERE endpoint = ? AND id != ?').bind(sub.endpoint, d.id).first('id');
    if (other) st.push(...forgetSt(env, other));
    st.push(env.DB.prepare('UPDATE devices SET endpoint = ?, p256dh = ?, auth = ?, seen = ? WHERE id = ?').bind(sub.endpoint, sub.p256dh, sub.auth, now, d.id));
  } else st.push(env.DB.prepare('UPDATE devices SET seen = ? WHERE id = ?').bind(now, d.id));
  for (const r of del) {
    if (typeof r !== 'string' || !RID.test(r)) throw new Bad(400, 'Bad reminder');
    st.push(env.DB.prepare('DELETE FROM pending WHERE device = ? AND rid = ?').bind(d.id, r));
  }
  let kept = 0;
  for (const x of add) {
    const r = x && x.r, at = x && x.at;
    if (typeof r !== 'string' || !RID.test(r) || !Number.isSafeInteger(at)) throw new Bad(400, 'Bad reminder');
    if (at > now + AHEAD || at < now - 10 * 6e4) continue;   // too far ahead, or already past: the app shows it itself
    kept++;
    st.push(env.DB.prepare(`INSERT INTO pending (device, rid, at, tries, next_try) VALUES (?, ?, ?, 0, ?)
      ON CONFLICT (device, rid) DO UPDATE SET at = excluded.at, tries = 0, next_try = excluded.next_try`).bind(d.id, r, at, at));
  }
  const have = await env.DB.prepare('SELECT COUNT(*) AS n FROM pending WHERE device = ?').bind(d.id).first('n');
  if (have + kept > MAX_PENDING * 2) throw new Bad(400, 'Too many reminders');
  await env.DB.batch(st);
  return { ok: true, scheduled: kept, key: env.VAPID_PUBLIC };
}

async function test(req, env, o, now) {
  const d = await deviceOf(env, o);
  if (now - d.last_test < 10000) throw new Bad(429, 'Wait a few seconds and try again.');
  await env.DB.prepare('UPDATE devices SET last_test = ?, seen = ? WHERE id = ?').bind(now, now, d.id).run();
  if (o.in != null) {
    const at = now + Math.min(60, Math.max(1, Math.round(+o.in) || 1)) * 6e4;
    await env.DB.prepare(`INSERT INTO pending (device, rid, at, tries, next_try) VALUES (?, 'test', ?, 0, ?)
      ON CONFLICT (device, rid) DO UPDATE SET at = excluded.at, tries = 0, next_try = excluded.next_try`).bind(d.id, at, at).run();
    return { ok: true, at };
  }
  let status = 0;
  try { status = await sendPush(d, { r: 'test', at: now }, vapidOf(env), { ttl: 600 }); } catch (e) { console.error('test push failed', e && e.message); }
  if (status === 404 || status === 410) await env.DB.batch(forgetSt(env, d.id));
  return { ok: status >= 200 && status < 300, status };
}

async function unsubscribe(req, env, o) {
  const d = await deviceOf(env, o);
  await env.DB.batch(forgetSt(env, d.id));
  return { ok: true };
}

const ROUTES = { '/subscribe': subscribe, '/schedule': schedule, '/test': test, '/unsubscribe': unsubscribe };

/* ---------- every minute ---------- */
export async function runDue(env, now) {
  const { results: due } = await env.DB.prepare(`SELECT p.device, p.rid, p.at, p.tries, d.endpoint, d.p256dh, d.auth
    FROM pending p JOIN devices d ON d.id = p.device WHERE p.next_try <= ? ORDER BY p.next_try LIMIT ${BATCH}`).bind(now).all();
  if (!due.length) return { sent: 0 };
  const st = [], go = [];
  for (const r of due) {
    if (now - r.at > LATE) { st.push(env.DB.prepare('DELETE FROM pending WHERE device = ? AND rid = ?').bind(r.device, r.rid)); continue; }
    // Moved on before sending, so a slow run can't overlap the next one and send twice.
    st.push(env.DB.prepare('UPDATE pending SET tries = tries + 1, next_try = ? WHERE device = ? AND rid = ?').bind(now + 12e4, r.device, r.rid));
    go.push(r);
  }
  await env.DB.batch(st);
  const v = vapidOf(env);
  const res = await Promise.all(go.map(async r => {
    let status = 0;
    const ttl = Math.max(60, Math.round((r.at + LATE - now) / 1000));
    try { status = await sendPush(r, { r: r.rid, at: r.at }, v, { ttl }); } catch (e) { console.error('push failed', e && e.message); }
    return { r, status };
  }));
  const after = [], gone = new Set();
  let sent = 0;
  for (const { r, status } of res) {
    const drop = env.DB.prepare('DELETE FROM pending WHERE device = ? AND rid = ?').bind(r.device, r.rid);
    if (status >= 200 && status < 300) { sent++; after.push(drop); }
    else if (status === 404 || status === 410) gone.add(r.device);
    else if (status === 0 || status === 429 || status >= 500) {
      const when = now + AGAIN[Math.min(r.tries + 1, AGAIN.length) - 1] * 6e4;
      after.push(when - r.at <= LATE ? env.DB.prepare('UPDATE pending SET next_try = ? WHERE device = ? AND rid = ?').bind(when, r.device, r.rid) : drop);
    } else after.push(drop);
  }
  for (const id of gone) after.push(...forgetSt(env, id));
  if (after.length) await env.DB.batch(after);
  return { sent, gone: gone.size };
}

export async function cleanup(env, now) {
  const old = 'SELECT id FROM devices WHERE seen < ?1';
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM pending WHERE device IN (${old})`).bind(now - QUIET),
    env.DB.prepare(`DELETE FROM devices WHERE id IN (${old})`).bind(now - QUIET),
    env.DB.prepare('DELETE FROM pending WHERE at < ?').bind(now - LATE - 36e5)
  ]);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url), cors = corsFor(req, env);
    if (req.method === 'OPTIONS') return cors ? new Response(null, { status: 204, headers: cors }) : new Response(null, { status: 403 });
    if (req.method === 'GET' && url.pathname === '/') return new Response('Symptom Diary reminders\n', { headers: { 'Content-Type': 'text/plain' } });
    if (req.method === 'GET' && url.pathname === '/key') return json({ key: env.VAPID_PUBLIC }, 200, cors);
    const route = req.method === 'POST' && ROUTES[url.pathname];
    if (!route) return json({ error: 'Not found' }, 404, cors);
    if (!cors) return json({ error: 'Not allowed' }, 403);
    try {
      return json(await route(req, env, await readBody(req), Date.now()), 200, cors);
    } catch (e) {
      if (e instanceof Bad) return json({ error: e.message }, e.status, cors);
      console.error('error', e && e.message);
      return json({ error: 'Server error' }, 500, cors);
    }
  },
  async scheduled(event, env) {
    const now = Date.now();
    await runDue(env, now);
    const d = new Date(now);
    if (d.getUTCHours() === 3 && d.getUTCMinutes() === 23) await cleanup(env, now);
  }
};
