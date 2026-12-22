# Video rooms — instant Jitsi (current) / Google Meet (dormant)

**Current (2026-12-22):** video rooms are instant Jitsi rooms
(`https://meet.jit.si/UnknownBuddy-<192-bit random>`), minted server-side
in `src/lib/video-room.ts`, one per chat, first-wins. Both buddies join
immediately — no host admission.

**Why Google Meet was dropped:** rooms created under the mother account
made both buddies uninvited guests who must knock, and on a consumer
Gmail account only the absent host can admit them, so nobody got in.
The Google OAuth code/endpoints below are kept dormant; the
`GOOGLE_MEET_*` env vars are harmless and no longer used by the active
video path.

---

# Google Meet auto-creation — one-time authorization

UnknownBuddy creates one real Google Meet room per chat server-side via the
Google Calendar API (`conferenceData.createRequest`, hangoutsMeet). This works
with the consumer Gmail mother account; the Meet REST API `spaces.create`
needs Google Workspace, so it is not used. Free, no billing.

Authorization happens in the browser — no secrets in chat. The refresh token
is stored server-side only (durable DB settings), never displayed or logged,
and can never be overwritten by a later authorization attempt. Only
unknownbuddies.parent@gmail.com can connect it (verified server-side).

Do every step signed in as **unknownbuddies.parent@gmail.com** only.
Never paste the client secret in chat — it goes straight into Vercel.

1. Go to https://console.cloud.google.com — create a project named
   `UnknownBuddy` (no billing needed).
2. APIs & Services -> Library -> search **Google Calendar API** -> Enable.
3. APIs & Services -> OAuth consent screen (Google Auth Platform):
   - User type / Audience: **External**
   - App name: `UnknownBuddy`, support email + developer email:
     unknownbuddies.parent@gmail.com
   - Homepage URL: `https://unknownbuddies.web.app`
   - Privacy policy URL: `https://unknownbuddies.web.app/privacy`
   - Scopes: add `https://www.googleapis.com/auth/calendar.events`
     ("See and edit events on all your calendars" — used only to create the
     temporary event that mints the Meet room, then delete it). The app also
     requests `openid` + `email` at authorization time, only to verify the
     authorizing account is the mother account before storing anything.
   - **Publish the app** (Audience -> Publish app -> Confirm). Important:
     while it stays in "Testing", refresh tokens expire after 7 days.
     Published-but-unverified is fine for your own account; Google will show
     an "unverified app" warning during approval — that is expected.
4. APIs & Services -> Credentials -> Create credentials -> OAuth client ID:
   - Application type: **Web application** (not Desktop), name
     `UnknownBuddy Meet`
   - Authorized redirect URI (exact):
     `https://unknownbuddies.vercel.app/api/google-meet/callback`
   - Copy the Client ID and Client secret (keep them private).
5. Vercel -> project `unknownbuddies` -> Settings -> Environment Variables:
   add for **Production**:
   - `GOOGLE_MEET_CLIENT_ID`
   - `GOOGLE_MEET_CLIENT_SECRET`
   (No refresh-token env var needed — the browser flow stores it
   server-side. `GOOGLE_MEET_REFRESH_TOKEN` is still honored if set, and
   `GOOGLE_MEET_REDIRECT_URI` can override the callback URI if the API
   origin ever changes.)
6. Redeploy the latest deployment in Vercel (Deployments -> ... -> Redeploy).
7. Visit https://unknownbuddies.vercel.app/api/google-meet/start
   - Approve as unknownbuddies.parent@gmail.com. Click Advanced ->
     "Go to UnknownBuddy (unsafe)" if the unverified warning appears,
     then Allow.
   - You should land on "Google Meet connected — close this tab".
   - Visiting the start link again says "already connected" and changes
     nothing; the stored token cannot be overwritten.
8. Test: two windows, match, Meet -> red **Send Meet link** -> one Join card
   appears for both -> both Join -> same room.

Until step 7 is done, the red button shows "Meet is being set up" and sends
nothing — no fake links. The start link likewise shows a "being set up"
page until steps 5–6 are done.
