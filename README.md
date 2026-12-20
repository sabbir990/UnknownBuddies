# UnknownBuddy

Anonymous buddy-help web app for real users — no simulated buddies or
fake counts; online/board numbers come from real presence. No signup,
temporary chats,
strict matching: **same mode + same topic + complementary role**, never a
random fallback.

Seven modes: 🆘 Help Exchange and 📚 Study Together (Launch),
🔁 Skill Swap and 🎤 Mock Interview (Next),
🧭 Newcomer Buddy, 📍 Ask a Local and 💛 Kindness Wall (Later).
Plus a live skills board with helper notifications and first-to-enter
claim, My Skills with an Available toggle, friend unlock after 2:00 of
active chat, emoji/GIF/sticker tray with real Bangla movie/drama reaction
clips, a Google Meet button in chat, EN/BN toggle, themes, reduced motion,
report/block, and a Kindness Wall with supportive replies. Inviting a
friend opens a **Friend's Discussion** with a fixed 30-minute lifetime
(warning at 5 minutes left); when time ends the chat closes for both
buddies and its messages are purged, keeping the free store light —
invite again to open a new conversation.

## Architecture (Vercel-friendly)

Next.js 16 (App Router) + React 19 + TypeScript, deployed on **Vercel**.
Vercel serverless cannot host a WebSocket hub, so realtime is layered:

| Concern | Production | Fallback (local / plain deploy) |
|---|---|---|
| Realtime notifications | **Pusher Channels** private per-user channels nudge the client to sync instantly; polling relaxes to a 15s/30s safety net while connected | Adaptive polling `GET /api/sync`: chat 2.5s, queue 3s, helper/claim 5s, home 15s, wall/ended 20s, hidden tab paused (presence heartbeat 25s vs 90s grace) — same features, slightly slower |
| Presence / queue / sessions / inbox | **Redis** (Upstash REST or Redis Cloud TCP), one versioned state document with compare-and-swap (Lua) so matching and first-claim stay atomic across serverless instances | In-memory state — **single instance only**; on Vercel without Upstash, users on different instances cannot see each other |
| Identities, friendships, blocks, reports, Kindness Wall | **Postgres** via `DATABASE_URL` (Neon/Supabase/Vercel Postgres, HTTP driver) | In-memory — lost on restart/redeploy |
| Country detection | Vercel geo header `x-vercel-ip-country` | Dev override only when `ALLOW_DEV_COUNTRY_OVERRIDE=1` (never in production) |

Safety: age rule — **minimum 14+; public modes (Live Board browsing,
Kindness Wall) open to 14–17, private 1-to-1 modes, friend add/invites,
skill listing/availability, incoming claim alerts and Google Meet are
18+ only**, enforced in the API (age band stored on the identity) as well
as the UI, with the age choice + kindness rules inside the modal where the
user tapped. Age is self-declared and remembered for the session only.
Server-side personal-info filter on every message
(Google Meet links via the Meet button are the one exception), report with
limited snapshot, block, per-user rate limits, `ADMIN_SECRET`-protected
moderation page at `/admin`. **There is no chat-history table** — messages
live only in short-TTL ephemeral state.

Key code:

- `shared/constants.ts` — modes, roles, topics, scope/language rules
- `shared/content.ts` — icebreakers, stickers, Bangla GIF clips, Meet validation
- `src/lib/matching.ts` — strict matching + first-claim rules (unit-tested)
- `src/lib/store.ts` — CAS state store (Upstash / memory)
- `src/lib/db.ts` — durable persistence (Postgres / memory)
- `src/lib/api.ts` — all API routes (`src/app/api/[...path]/route.ts`)
- `src/components/UnknownBuddiesApp.tsx` — dashboard, board/skills/mode/friends
  modals, matching, chat, tray, Meet, Kindness Wall

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000 — works with zero env vars
npm test           # unit tests (matching, claim, scope, filter, Meet)
npm run typecheck
npm run lint
npm run build
```

To test Bangladesh-only matching locally, set `ALLOW_DEV_COUNTRY_OVERRIDE=1`
in `.env.local` and open `http://localhost:3000/?country=BD` (or send an
`x-dev-country: BD` header). Open two browser profiles to test matching:
one lists Programming under My Skills + Available, the other requests
Programming help — the helper gets the top-corner notification.

## Environment variables

See `.env.example`. Summary:

| Variable | Needed for | Free tier |
|---|---|---|
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | Correct matching across Vercel instances | Upstash free Redis |
| `UNKNOWNBUDDY_REDIS_REDIS_URL` (or `REDIS_URL`) | Same, when Redis is added via Vercel Marketplace Storage (resource `unknownbuddy-redis`, Redis Cloud); reached with a TCP/TLS Redis client server-side | Redis free tier |
| `DATABASE_URL` | Durable identities/friends/blocks/reports/wall | Neon or Supabase free Postgres |
| `UNKNOWNBUDDY_DB_DATABASE_URL` | Same, when Neon is added via Vercel Marketplace Storage (resource `unknownbuddy-db`) | Neon free Postgres |
| `PUSHER_APP_ID`, `PUSHER_KEY`, `PUSHER_SECRET`, `PUSHER_CLUSTER` | Instant notifications | Pusher Channels sandbox (free) |
| `NEXT_PUBLIC_PUSHER_KEY`, `NEXT_PUBLIC_PUSHER_CLUSTER` | Client Pusher subscription (key/cluster only) | — |
| `ADMIN_SECRET` | Reading reports at `/admin` | — (long random string) |
| `ALLOW_DEV_COUNTRY_OVERRIDE` | Local BD-scope testing only | Never set in production |

Tables are auto-created on first use; `migrations/0001_postgres.sql` is the
reference schema if you prefer applying it manually.

## Deploy on Vercel

1. Push this repo to GitHub (see below).
2. Create free accounts and copy keys:
   - **Upstash** → create a Redis database → copy the REST URL + token.
   - **Neon** (or Supabase) → create a Postgres database → copy the
     connection string as `DATABASE_URL`.
   - **Pusher** → create a Channels app → copy app id/key/secret/cluster.
3. In **Vercel** → Add New Project → import the GitHub repo. Framework
   preset: Next.js (auto-detected; `vercel.json` is included). No build
   settings to change.
4. Project → Settings → Environment Variables: add every variable from
   `.env.example` (skip `ALLOW_DEV_COUNTRY_OVERRIDE`). Set
   `NEXT_PUBLIC_PUSHER_KEY`/`NEXT_PUBLIC_PUSHER_CLUSTER` to the same
   key/cluster as the server Pusher vars.
5. Deploy. Then open the production URL in two browsers/profiles and run
   the matching test above. Check `/admin` with your `ADMIN_SECRET`.
6. Optional: add your custom domain in Project → Settings → Domains.

A plain deploy with **no env vars** also boots (in-memory + polling), which
is fine for a first look — but matching across instances and durable
friends/wall data need Upstash + `DATABASE_URL`, and instant notifications
need Pusher.

## Free capacity notes (adaptive polling + Pusher Sandbox)

Polling cost per 10-minute visit (syncs + presence heartbeats), before
this upgrade 290 everywhere:

| State | Polling only | Pusher connected |
|---|---|---|
| Home / idle browsing | 64 | 44 |
| Helper Available awaiting claim | 144 | 64 |
| Queue / searching | 224 | 64 |
| Active chat | 264 | 64 |

To enable Pusher (free Sandbox, no card): create an account at
pusher.com → Channels → Create app (name e.g. `unknownbuddy`, cluster
closest to users, e.g. `ap2` for South Asia) → App Keys tab. In Vercel
Project → Settings → Environment Variables (Production + Preview) add
`PUSHER_APP_ID`, `PUSHER_KEY`, `PUSHER_SECRET`, `PUSHER_CLUSTER` from
App Keys, plus `NEXT_PUBLIC_PUSHER_KEY` = same key and
`NEXT_PUBLIC_PUSHER_CLUSTER` = same cluster. Never paste the secret in
chat/code. Redeploy, then `/api/public` should report
`transport: "pusher+polling"`. Without keys the app polls adaptively
and everything still works; if Pusher disconnects, clients fall back
to fast polling automatically.

## GitHub

```bash
git remote add origin https://github.com/sabbir990/UnknownBuddies.git
git push -u origin main
```

(The local repo is already initialized with `origin` set to that URL and an
initial commit; pushing requires your GitHub sign-in.)

## Honest limits / next steps

- **Google Meet:** "Create Meet & send invite" opens `meet.google.com/new`
  and auto-sends a Join card, but a web page cannot read the room code
  Google creates in that tab. Pasting the real link sends the exact room.
  True one-tap same-room creation needs Google Meet API + OAuth on the server.
- **Bangla GIF clips** are hotlinked from Tenor's media CDN (GifGari
  uploads, verified loading). For public launch, switch to the official
  Tenor/GIPHY API for licensing and search at scale.
- **State document:** ephemeral state is one JSON document with CAS —
  correct and simple for MVP traffic. At high concurrency, split presence/
  queue/sessions into per-key Redis structures.
- **Sample ads** in the side rails are placeholders; no ad network or
  tracking is wired.
- Legal pages (`/privacy`, `/terms`, `/safety`) are drafts — get legal
  review before public launch.
