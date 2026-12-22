#!/usr/bin/env node
/**
 * One-time Google Meet authorization for the UnknownBuddy mother account.
 * Run LOCALLY (never paste secrets in chat):
 *   GOOGLE_MEET_CLIENT_ID=... GOOGLE_MEET_CLIENT_SECRET=... \
 *     node scripts/google-meet-oauth.mjs
 * Opens an auth URL to approve as unknownbuddies.parent@gmail.com,
 * catches the redirect on 127.0.0.1:8765, exchanges the code, and
 * prints the refresh token in THIS terminal only. Paste that token
 * directly into Vercel env GOOGLE_MEET_REFRESH_TOKEN.
 */
import { createServer } from "node:http";

const clientId = process.env.GOOGLE_MEET_CLIENT_ID;
const clientSecret = process.env.GOOGLE_MEET_CLIENT_SECRET;
if (!clientId || !clientSecret) {
  console.error("Set GOOGLE_MEET_CLIENT_ID and GOOGLE_MEET_CLIENT_SECRET first.");
  process.exit(1);
}
const redirectUri = "http://127.0.0.1:8765/oauth2callback";
const authUrl = "https://accounts.google.com/o/oauth2/v2/auth?" + new URLSearchParams({
  client_id: clientId,
  redirect_uri: redirectUri,
  response_type: "code",
  scope: "https://www.googleapis.com/auth/calendar.events",
  access_type: "offline",
  prompt: "consent",
  login_hint: "unknownbuddies.parent@gmail.com",
});
console.log("\n1) Open this URL and approve as unknownbuddies.parent@gmail.com:\n");
console.log(authUrl + "\n");

const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://127.0.0.1:8765");
  if (url.pathname !== "/oauth2callback") { res.writeHead(404).end(); return; }
  const code = url.searchParams.get("code");
  if (!code) { res.writeHead(400).end("No code received."); return; }
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code, client_id: clientId, client_secret: clientSecret,
      redirect_uri: redirectUri, grant_type: "authorization_code",
    }),
  });
  const data = await tokenRes.json().catch(() => ({}));
  if (!tokenRes.ok || !data.refresh_token) {
    res.writeHead(500).end("Exchange failed — check terminal.");
    console.error("Token exchange failed:", data.error || tokenRes.status,
      data.refresh_token ? "" : "(no refresh_token: revoke prior access at myaccount.google.com/permissions and retry)");
    server.close(); process.exit(1);
  }
  res.writeHead(200, { "Content-Type": "text/html" })
    .end("<h2>Done — return to your terminal.</h2>");
  console.log("\n2) Paste these into Vercel (project unknownbuddies -> Settings -> Environment Variables, Production):\n");
  console.log("GOOGLE_MEET_CLIENT_ID       = (the client id you used)");
  console.log("GOOGLE_MEET_CLIENT_SECRET   = (the client secret you used)");
  console.log("GOOGLE_MEET_REFRESH_TOKEN   = " + data.refresh_token);
  console.log("\n3) Redeploy on Vercel, then test Meet in a chat. Never paste these values in chat.\n");
  server.close(); process.exit(0);
});
server.listen(8765, "127.0.0.1");
