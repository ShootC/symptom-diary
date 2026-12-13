// End to end against `wrangler dev --test-scheduled` on 127.0.0.1:8787, with a stand-in push service on :9999.
import http from 'node:http';
import { newPhone, decrypt } from './receiver.mjs';

const W = 'http://127.0.0.1:8787', O = { Origin: 'http://localhost:8765', 'Content-Type': 'application/json' };
const got = [];
const phone = await newPhone();
const srv = http.createServer((req, res) => {
  const chunks = []; req.on('data', c => chunks.push(c));
  req.on('end', async () => {
    try { const m = await decrypt(Buffer.concat(chunks), phone); got.push(typeof m === "string" ? JSON.parse(m) : m); } catch (e) { got.push({ err: e.message }); }
    res.writeHead(201); res.end();
  });
}).listen(9999, '127.0.0.1');
const post = (p, b, h = O) => fetch(W + p, { method: 'POST', headers: h, body: JSON.stringify(b) }).then(async r => ({ s: r.status, d: await r.json() }));
const cron = () => fetch(W + '/cdn-cgi/handler/scheduled');
const ok = (c, m) => { if (!c) { console.error('FAIL', m); process.exitCode = 1; } else console.log('ok', m); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const sub = { endpoint: 'http://127.0.0.1:9999/push/abc', keys: { p256dh: phone.p256dh, auth: phone.auth } };
ok((await post('/subscribe', { sub }, { 'Content-Type': 'application/json', Origin: 'https://evil.example' })).s === 403, 'other sites are refused');
const s = await post('/subscribe', { sub });
ok(s.s === 200 && s.d.id && s.d.token, 'subscribe');
const { id, token } = s.d;
ok((await post('/schedule', { id, token: 'x' + token.slice(1), add: [] })).s === 401, 'wrong token refused');
ok((await post('/schedule', { id, token, add: [{ r: 'chili', at: Date.now() }] })).s === 400, 'reminder ids with words in them are refused');
const now = Date.now();
const sc = await post('/schedule', { id, token, add: [{ r: 'm:abcd1234:30', at: now + 1500 }, { r: 'm:abcd1234:60', at: now + 1500 }, { r: 'm:far00000:30', at: now + 7 * 36e5 }] });
ok(sc.s === 200 && sc.d.scheduled === 2, 'schedule two, ignore one too far ahead');
ok((await post('/schedule', { id, token, del: ['m:abcd1234:60'] })).s === 200, 'cancel one');
await cron(); await sleep(500);
ok(got.length === 0, 'nothing sent before it is due');
await sleep(1500); await cron(); await sleep(1000);
ok(got.length === 1 && got[0].r === 'm:abcd1234:30', 'due reminder sent, cancelled one not: ' + JSON.stringify(got));
await cron(); await sleep(500);
ok(got.length === 1, 'sent only once');
const t = await post('/test', { id, token });
ok(t.s === 200 && t.d.ok && got[1] && got[1].r === 'test', 'test push');
ok((await post('/unsubscribe', { id, token })).s === 200, 'unsubscribe');
ok((await post('/schedule', { id, token, add: [] })).s === 401, 'forgotten after unsubscribe');
srv.close();
