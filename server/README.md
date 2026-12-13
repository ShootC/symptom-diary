# Symptom Diary reminder server

A small Cloudflare Worker that sends the after-meal check-in reminders (30 minutes and 1 hour after a logged meal). Same approach as the Stepwise reminder server, on the Workers free plan.

## What it knows
- the push address the browser gave it and the browser's two encryption keys
- each pending reminder as a random id like `m:mxlfhh73rzcsg:30` and the time it is due

It never sees food, symptoms, notes or any health data. A push carries only `{ r, at }`, encrypted so only the phone can read it; the phone's service worker writes the words from labels kept on the phone. Reminders are deleted once sent or 2 hours late; phones quiet for 60 days are removed. Request logs are off. Only https://shootc.github.io may call it.

## Routes
`GET /key`, `POST /subscribe`, `POST /schedule` (add / cancel), `POST /test`, `POST /unsubscribe`, plus a cron job every minute.

## Test locally
```
npm install
node scripts/vapid-keys.mjs   # put keys in .dev.vars with ALLOWED_ORIGINS=http://localhost:8765 and DEV_PUSH_ORIGIN=http://127.0.0.1:9999
npx wrangler d1 execute symptom-diary-reminders --local --file schema.sql
npx wrangler dev --test-scheduled --port 8787 --ip 127.0.0.1
node test/e2e.mjs             # in another terminal
```

## Deploy
```
npx wrangler d1 create symptom-diary-reminders            # database_id into wrangler.jsonc
npx wrangler d1 execute symptom-diary-reminders --remote --file schema.sql
node scripts/vapid-keys.mjs                               # publicKey into wrangler.jsonc vars; privateKey as the secret
npx wrangler secret put VAPID_PRIVATE
npx wrangler deploy
```
Then check `SERVER` in `../app.js` matches the Worker's URL.
