# Do Christmas for Me

Nigerian festive greeting app (Next.js App Router + Postgres). Free, no login, WhatsApp-ready.
Slice 1: **Send a Greeting** (6-step wizard, share link, recipient experience).
Slice 2: **AI message writing**, **voice messages** (record or upload), **custom background music** (upload), and the **"Do Christmas for Me!" blessing page** with voluntary Paystack payments.

## Run it

```bash
npm install
cp .env.example .env.local            # set DATABASE_URL
docker run -d --name christmas-pg -p 5432:5432 -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=christmas postgres:16
npm run migrate                       # applies db/migrations/*.sql
npm run dev                           # http://localhost:3000
npm test                              # 165 tests (unit, API, SQL checks, real-browser e2e)
```

Without `DATABASE_URL` the app runs on **in-memory storage**, in development *and* production (production logs a one-time warning).
`GET /api/health` shows which mode is active.
Browser e2e tests need Playwright's Chromium once: `npx playwright install chromium`.

## Configuration (.env.local)

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres (required in production) |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | AI writing. Unset = "generate" falls back to templates, "improve" returns 503 |
| `PAYSTACK_SECRET_KEY` | Payments. Unset = blessing pages show "Payments aren't available right now" |
| `ALLOW_VOLATILE_PAYMENTS` | In production *without* Postgres, payments are **off** unless this is `true` (a restart would forget contributions) |
| `MEMORY_AUDIO_MAX_MB` | Cap for uploaded audio held in memory (default 150) |
| `APP_URL` | Public site URL used in payment callbacks and share links |

**Paystack setup:** in the Paystack dashboard set the webhook URL to `https://<your-domain>/api/webhooks/paystack`.
A blessing is only counted when Paystack confirms it (signed webhook, or server-side verify when the visitor returns), and the amount must match what was requested.
Test with Paystack **test keys** before going live.

## Routes

`/create` hub · `/create/greeting` · `/create/blessing` · `/g/<slug>` greeting · `/bless/<slug>` public blessing page ·
`/bless/edit/<slug>?token=…` private owner page · API under `/api/*` (greetings, blessings, contributions, voice, ai/message, webhooks/paystack)

## Layout

- `src/lib/domain/`: options, validation, season (Dec 28 switch in Africa/Lagos), slugs, message templates
- `src/lib/repo/`: `GreetingRepository` interface, Postgres + in-memory implementations
- `src/lib/service.ts`, `api.ts`: create/open logic and request handlers (routes in `app/api/` are thin wrappers)
- `src/components/`: `Wizard`, `GreetingExperience` · `app/`: pages · `db/migrations/`: SQL

## In-memory mode: what to know

Works well for demos and a single long-running Node server (`next start`). It does **not** work on serverless or multi-instance hosting (each instance has its own memory, so links would 404 randomly).
Everything is lost on restart. Stores are capped (20k greetings, 20k blessing pages, 150 MB of audio) and evict the oldest first so the server can't be pushed out of memory.

## Uploads, reports and takedowns

- Voice messages: record or upload, up to 45 s / 1.5 MB. Custom music: upload only after ticking "I own this track or have permission", 5 s to 2 min / 5 MB. The server checks the file's real bytes (MP3, M4A, OGG/Opus, WebM) and records when the rights box was ticked.
- Recipients can **Report this greeting** when it has uploaded audio (`POST /api/reports`, rate-limited). Reports land in the `reports` table (or memory).
- To remove an audio file after a report: `npm run takedown -- <audio-id>` (Postgres only). It is then served as 410 Gone and the greeting shows "Music couldn't be loaded".

## Known gaps (decide before launch)

- **Uploaded audio duration** is declared by the browser and not re-measured on the server (size caps still apply). Add server-side probing (e.g. ffprobe) if that matters.
- **Copyright** is handled by a rights checkbox, reports and takedown, not by automatic detection. Consider a terms page and a named contact for takedown requests.

- **Payouts:** contributions are collected by your Paystack account; how creators are paid out (Paystack subaccounts/transfers or manual) and any KYC/legal review is not built.
- **Orphaned voice notes** (recorded but never published) need a periodic cleanup job; the partial index `voice_notes_orphans_idx` supports it.
- **Voice storage** is Postgres `bytea` (max ~1.5 MB / 45 s). Move to object storage at scale.
- **Rate limiter** for the AI endpoint is in-memory per instance; use Redis/Postgres if you run several instances. Create endpoints have no rate limit yet.
- **AI output** is prompted to stay safe/honest but is not passed through a moderation step.
- **Background music** is five original synthesised placeholder loops in `public/audio/` (regenerate with `python3 scripts/generate-music.py`).
  Replace any file with a produced track of the same name (`christmas-instrumental`, `afrobeat-instrumental`, `soft-piano`, `festive-orchestra`, `calm-emotional`). Please listen to them and judge the taste yourself.
