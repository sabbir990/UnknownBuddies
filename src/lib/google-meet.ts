import { createHmac, timingSafeEqual } from "node:crypto";
import { parseMeetLink } from "@shared/content";
import { getDb } from "./db";

/**
 * Server-created REAL Google Meet rooms.
 *
 * Route: Google Calendar API events.insert with
 * conferenceData.createRequest (hangoutsMeet). This works with a
 * consumer Gmail account; the Meet REST API spaces.create does not
 * (Workspace only). The mother account authorizes once; its OAuth
 * refresh token lives only server-side: env GOOGLE_MEET_REFRESH_TOKEN,
 * or stored via the one-time web OAuth flow below
 * (GET /api/google-meet/start -> Google -> /api/google-meet/callback)
 * in the durable DB settings table. It is never returned, displayed,
 * or logged. Client id/secret live only in Vercel env vars:
 *   GOOGLE_MEET_CLIENT_ID / GOOGLE_MEET_CLIENT_SECRET
 * Scopes granted: calendar.events (create/delete the temporary event
 * that mints the room) + openid/email (verify the authorizing account
 * is the mother account before storing anything).
 */
export class MeetNotConfiguredError extends Error {
  constructor() { super("MEET_NOT_CONFIGURED"); }
}
export class MeetCreateError extends Error {}

type Creator = (sessionId: string) => Promise<string>;
let testCreator: Creator | null = null;
/** Tests only: inject a fake Google room creator. */
export function __setMeetCreatorForTests(fn: Creator | null): void {
  testCreator = fn;
}

export const MEET_MOTHER_EMAIL = "unknownbuddies.parent@gmail.com";
export const MEET_TOKEN_SETTING_KEY = "google_meet_refresh_token";
const MEET_SCOPE =
  "openid email https://www.googleapis.com/auth/calendar.events";
const DEFAULT_REDIRECT_URI =
  "https://unknownbuddies.vercel.app/api/google-meet/callback";
const STATE_TTL_MS = 15 * 60_000;

function clientId(): string | undefined {
  return process.env.GOOGLE_MEET_CLIENT_ID || undefined;
}
function clientSecret(): string | undefined {
  return process.env.GOOGLE_MEET_CLIENT_SECRET || undefined;
}

/** Refresh token from env, else the one stored by the OAuth callback. */
export async function meetRefreshToken(): Promise<string | null> {
  if (process.env.GOOGLE_MEET_REFRESH_TOKEN) {
    return process.env.GOOGLE_MEET_REFRESH_TOKEN;
  }
  return getDb().getSetting(MEET_TOKEN_SETTING_KEY).catch(() => null);
}

export async function meetConfigured(): Promise<boolean> {
  return Boolean(clientId() && clientSecret() && (await meetRefreshToken()));
}

async function accessToken(refreshToken: string): Promise<string> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId()!,
      client_secret: clientSecret()!,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string };
  if (!res.ok || !data.access_token) throw new MeetCreateError("token_refresh_failed");
  return data.access_token;
}

export async function createGoogleMeetRoom(sessionId: string): Promise<string> {
  if (testCreator) return testCreator(sessionId);
  const refreshToken = await meetRefreshToken();
  if (!clientId() || !clientSecret() || !refreshToken) {
    throw new MeetNotConfiguredError();
  }
  const token = await accessToken(refreshToken);
  const start = new Date(Date.now() + 60_000);
  const end = new Date(Date.now() + 61 * 60_000);
  const res = await fetch(
    "https://www.googleapis.com/calendar/v3/calendars/primary/events?conferenceDataVersion=1&sendUpdates=none",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        summary: "UnknownBuddy chat",
        description: "Video room for an UnknownBuddy chat. Both buddies join this same room.",
        start: { dateTime: start.toISOString() },
        end: { dateTime: end.toISOString() },
        visibility: "private",
        reminders: { useDefault: false },
        conferenceData: {
          createRequest: {
            // Deterministic per chat: Google dedupes by requestId, so a
            // retry for the same chat cannot mint a second room.
            requestId: `unknownbuddy-${sessionId}`.slice(0, 100),
            conferenceSolutionKey: { type: "hangoutsMeet" },
          },
        },
      }),
    },
  );
  const event = (await res.json().catch(() => ({}))) as {
    id?: string;
    hangoutLink?: string;
    conferenceData?: { entryPoints?: { entryPointType?: string; uri?: string }[] };
  };
  const raw =
    event.hangoutLink ||
    event.conferenceData?.entryPoints?.find((e) => e.entryPointType === "video")?.uri ||
    "";
  const link = parseMeetLink(raw);
  if (!res.ok || !link) throw new MeetCreateError("calendar_insert_failed");
  // Remove the temporary calendar event; the Meet link stays valid.
  if (event.id) {
    await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(event.id)}?sendUpdates=none`,
      { method: "DELETE", headers: { Authorization: `Bearer ${token}` } },
    ).catch(() => undefined);
  }
  return link;
}

// ------------------------------------------------------------ web OAuth
// One-time authorization in the browser, no secrets in chat:
//   visit /api/google-meet/start -> approve as the mother account ->
//   Google redirects to /api/google-meet/callback -> refresh token is
//   stored server-side only. Once stored (or env token set), both
//   endpoints refuse to overwrite it.

function redirectUri(req: Request): string {
  if (process.env.GOOGLE_MEET_REDIRECT_URI) {
    return process.env.GOOGLE_MEET_REDIRECT_URI;
  }
  try {
    const origin = new URL(req.url).origin;
    const host = new URL(origin).hostname;
    // Callback must land on the API origin. Only our production Vercel
    // origin (and localhost for dev) may derive it; anything else
    // (e.g. the static web.app front-end) falls back to production.
    if (
      origin === "https://unknownbuddies.vercel.app" ||
      host === "localhost" || host === "127.0.0.1"
    ) {
      return `${origin}/api/google-meet/callback`;
    }
  } catch { /* fall through */ }
  return DEFAULT_REDIRECT_URI;
}

/** state = "<issuedAtMs>.<base64url HMAC-SHA256(issuedAtMs, clientSecret)>" */
export function createMeetOAuthState(now = Date.now()): string {
  const ts = String(now);
  const sig = createHmac("sha256", clientSecret() || "")
    .update(ts).digest("base64url");
  return `${ts}.${sig}`;
}

export function verifyMeetOAuthState(
  state: string | null, now = Date.now(),
): boolean {
  if (!state || !clientSecret()) return false;
  const [ts, sig] = state.split(".");
  if (!ts || !sig || !/^\d+$/.test(ts)) return false;
  const issued = Number(ts);
  if (now - issued > STATE_TTL_MS || issued - now > 60_000) return false;
  const expected = createHmac("sha256", clientSecret()!)
    .update(ts).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

function meetPage(title: string, body: string, status = 200): Response {
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<title>${title} — UnknownBuddy</title></head>` +
    `<body style="font-family:system-ui,sans-serif;background:#fff7ed;` +
    `color:#334155;display:grid;place-items:center;min-height:100vh;margin:0">` +
    `<main style="max-width:26rem;padding:2rem;text-align:center">` +
    `<h1 style="font-size:1.4rem">${title}</h1><p>${body}</p></main></body></html>`,
    {
      status,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    },
  );
}

export async function handleGoogleMeetStart(req: Request): Promise<Response> {
  if (!clientId() || !clientSecret()) {
    return meetPage(
      "Google Meet is being set up",
      "Meet authorization is not configured yet. Please try again soon.",
      503,
    );
  }
  if (await meetRefreshToken()) {
    return meetPage(
      "Google Meet already connected",
      "UnknownBuddy already has its Google Meet authorization. " +
      "Nothing was changed — you can close this tab.",
    );
  }
  const params = new URLSearchParams({
    client_id: clientId()!,
    redirect_uri: redirectUri(req),
    response_type: "code",
    scope: MEET_SCOPE,
    access_type: "offline",
    prompt: "consent",
    login_hint: MEET_MOTHER_EMAIL,
    state: createMeetOAuthState(),
  });
  return new Response(null, {
    status: 302,
    headers: {
      Location: `https://accounts.google.com/o/oauth2/v2/auth?${params}`,
      "Cache-Control": "no-store",
    },
  });
}

function emailFromIdToken(idToken: unknown): string | null {
  if (typeof idToken !== "string") return null;
  try {
    // The token came directly from Google's token endpoint over TLS in
    // this same request, so decoding its claims here is safe.
    const payload = JSON.parse(
      Buffer.from(idToken.split(".")[1], "base64url").toString("utf8"),
    ) as { email?: string; email_verified?: boolean };
    return payload.email_verified ? payload.email ?? null : null;
  } catch {
    return null;
  }
}

export async function handleGoogleMeetCallback(
  req: Request,
): Promise<Response> {
  const url = new URL(req.url);
  if (!clientId() || !clientSecret()) {
    return meetPage(
      "Google Meet is being set up",
      "Meet authorization is not configured yet. Nothing was stored.",
      503,
    );
  }
  if (await meetRefreshToken()) {
    return meetPage(
      "Google Meet already connected",
      "UnknownBuddy already has its Google Meet authorization, so this " +
      "attempt was refused and nothing was overwritten. Close this tab.",
      409,
    );
  }
  if (url.searchParams.get("error") || !url.searchParams.get("code")) {
    return meetPage(
      "Authorization not completed",
      "Google did not return an authorization code. Nothing was stored.",
      400,
    );
  }
  if (!verifyMeetOAuthState(url.searchParams.get("state"))) {
    return meetPage(
      "Authorization link expired",
      "This authorization link is invalid or older than 15 minutes. " +
      "Start again from /api/google-meet/start. Nothing was stored.",
      400,
    );
  }
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId()!,
      client_secret: clientSecret()!,
      code: url.searchParams.get("code")!,
      grant_type: "authorization_code",
      redirect_uri: redirectUri(req),
    }),
  });
  const data = (await res.json().catch(() => ({}))) as {
    refresh_token?: string; id_token?: string;
  };
  if (!res.ok || !data.refresh_token) {
    return meetPage(
      "Authorization failed",
      "Google did not issue a refresh token. Nothing was stored — " +
      "please start again from /api/google-meet/start.",
      502,
    );
  }
  // Only the mother account may connect Meet; anyone else's token is
  // discarded, never stored.
  if (emailFromIdToken(data.id_token) !== MEET_MOTHER_EMAIL) {
    return meetPage(
      "Wrong Google account",
      `Please authorize as ${MEET_MOTHER_EMAIL}. ` +
      "Nothing was stored.",
      403,
    );
  }
  const stored = await getDb().setSettingIfAbsent(
    MEET_TOKEN_SETTING_KEY, data.refresh_token,
  );
  if (!stored) {
    return meetPage(
      "Google Meet already connected",
      "Another authorization finished first, so this one was refused " +
      "and nothing was overwritten. Close this tab.",
      409,
    );
  }
  return meetPage(
    "Google Meet connected",
    "Google Meet connected — close this tab. UnknownBuddy can now " +
    "create one shared Meet room per chat.",
  );
}
