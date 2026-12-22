# Google Meet auto-creation — one-time authorization

UnknownBuddy creates one real Google Meet room per chat server-side via the
Google Calendar API (`conferenceData.createRequest`, hangoutsMeet). This works
with the consumer Gmail mother account; the Meet REST API `spaces.create`
needs Google Workspace, so it is not used. Free, no billing.

Do every step signed in as **unknownbuddies.parent@gmail.com** only.
Never paste the client secret or refresh token in chat — they go straight
into Vercel.

1. Go to https://console.cloud.google.com — create a project named
   `UnknownBuddy` (no billing needed).
2. APIs & Services -> Library -> search **Google Calendar API** -> Enable.
3. APIs & Services -> OAuth consent screen (Google Auth Platform):
   - User type / Audience: **External**
   - App name: `UnknownBuddy`, support email + developer email:
     unknownbuddies.parent@gmail.com
   - Scopes: add only `https://www.googleapis.com/auth/calendar.events`
     ("See and edit events on all your calendars" — used only to create the
     temporary event that mints the Meet room, then delete it)
   - **Publish the app** (Audience -> Publish app -> Confirm). Important:
     while it stays in "Testing", refresh tokens expire after 7 days.
     Published-but-unverified is fine for your own account; Google will show
     an "unverified app" warning during approval — that is expected.
4. APIs & Services -> Credentials -> Create credentials -> OAuth client ID:
   - Application type: **Desktop app**, name `UnknownBuddy Meet`
   - Copy the Client ID and Client secret (keep them private).
5. On your computer, in the repo folder, run (paste your values in place of
   the dots — in your terminal only):
   ```
   GOOGLE_MEET_CLIENT_ID=... GOOGLE_MEET_CLIENT_SECRET=... node scripts/google-meet-oauth.mjs
   ```
   (Windows PowerShell: set them with `$env:GOOGLE_MEET_CLIENT_ID="..."` first.)
6. Open the URL the script prints, choose unknownbuddies.parent@gmail.com,
   click Advanced -> "Go to UnknownBuddy (unsafe)" if the unverified warning
   appears, then Allow.
7. The script prints the refresh token in your terminal.
8. Vercel -> project `unknownbuddies` -> Settings -> Environment Variables:
   add for **Production**:
   - `GOOGLE_MEET_CLIENT_ID`
   - `GOOGLE_MEET_CLIENT_SECRET`
   - `GOOGLE_MEET_REFRESH_TOKEN`
9. Redeploy the latest deployment in Vercel (Deployments -> ... -> Redeploy).
10. Test: two windows, match, Meet -> red **Send Meet link** -> one Join card
    appears for both -> both Join -> same room.

Until step 9 is done, the red button shows "Meet is being set up" and sends
nothing — no fake links.
