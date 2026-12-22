import { parseMeetLink } from "@shared/content";

/**
 * Server-created REAL Google Meet rooms.
 *
 * Route: Google Calendar API events.insert with
 * conferenceData.createRequest (hangoutsMeet). This works with a
 * consumer Gmail account; the Meet REST API spaces.create does not
 * (Workspace only). The mother account authorizes once; its OAuth
 * refresh token lives only in Vercel env vars:
 *   GOOGLE_MEET_CLIENT_ID / GOOGLE_MEET_CLIENT_SECRET /
 *   GOOGLE_MEET_REFRESH_TOKEN
 * Scope granted: https://www.googleapis.com/auth/calendar.events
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

export function meetConfigured(): boolean {
  return Boolean(
    process.env.GOOGLE_MEET_CLIENT_ID &&
    process.env.GOOGLE_MEET_CLIENT_SECRET &&
    process.env.GOOGLE_MEET_REFRESH_TOKEN,
  );
}

async function accessToken(): Promise<string> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_MEET_CLIENT_ID!,
      client_secret: process.env.GOOGLE_MEET_CLIENT_SECRET!,
      refresh_token: process.env.GOOGLE_MEET_REFRESH_TOKEN!,
      grant_type: "refresh_token",
    }),
  });
  const data = (await res.json().catch(() => ({}))) as { access_token?: string };
  if (!res.ok || !data.access_token) throw new MeetCreateError("token_refresh_failed");
  return data.access_token;
}

export async function createGoogleMeetRoom(sessionId: string): Promise<string> {
  if (testCreator) return testCreator(sessionId);
  if (!meetConfigured()) throw new MeetNotConfiguredError();
  const token = await accessToken();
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
