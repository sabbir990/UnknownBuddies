import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleApi } from "../src/lib/api";
import { getDb } from "../src/lib/db";
import {
  MEET_TOKEN_SETTING_KEY, createGoogleMeetRoom, createMeetOAuthState,
} from "../src/lib/google-meet";

const ORIGIN = "https://unknownbuddies.vercel.app";
const ENV_KEYS = [
  "GOOGLE_MEET_CLIENT_ID", "GOOGLE_MEET_CLIENT_SECRET",
  "GOOGLE_MEET_REFRESH_TOKEN", "GOOGLE_MEET_REDIRECT_URI",
] as const;
const saved: Record<string, string | undefined> = {};

function idToken(email: string): string {
  const payload = Buffer.from(
    JSON.stringify({ email, email_verified: true }),
  ).toString("base64url");
  return `header.${payload}.sig`;
}

beforeEach(async () => {
  for (const k of ENV_KEYS) { saved[k] = process.env[k]; delete process.env[k]; }
  process.env.GOOGLE_MEET_CLIENT_ID = "test-client-id";
  process.env.GOOGLE_MEET_CLIENT_SECRET = "test-client-secret";
  await getDb().deleteSetting(MEET_TOKEN_SETTING_KEY);
});
afterEach(async () => {
  vi.unstubAllGlobals();
  for (const k of ENV_KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  await getDb().deleteSetting(MEET_TOKEN_SETTING_KEY);
});

describe("Google Meet web OAuth flow", () => {
  it("start: redirects to Google with offline consent + mother hint", async () => {
    const r = await handleApi(
      new Request(`${ORIGIN}/api/google-meet/start`),
      ["google-meet", "start"],
    );
    expect(r.status).toBe(302);
    const loc = new URL(r.headers.get("location")!);
    expect(loc.origin + loc.pathname)
      .toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(loc.searchParams.get("client_id")).toBe("test-client-id");
    expect(loc.searchParams.get("redirect_uri"))
      .toBe(`${ORIGIN}/api/google-meet/callback`);
    expect(loc.searchParams.get("scope"))
      .toContain("https://www.googleapis.com/auth/calendar.events");
    expect(loc.searchParams.get("access_type")).toBe("offline");
    expect(loc.searchParams.get("prompt")).toBe("consent");
    expect(loc.searchParams.get("login_hint"))
      .toBe("unknownbuddies.parent@gmail.com");
    expect(loc.searchParams.get("state")).toMatch(/^\d+\./);
  });

  it("start: not-configured page before env set, no redirect", async () => {
    delete process.env.GOOGLE_MEET_CLIENT_ID;
    delete process.env.GOOGLE_MEET_CLIENT_SECRET;
    const r = await handleApi(
      new Request(`${ORIGIN}/api/google-meet/start`),
      ["google-meet", "start"],
    );
    expect(r.status).toBe(503);
    expect(await r.text()).toContain("being set up");
  });

  it("callback: verifies state, stores token server-side, never displays it", async () => {
    const fetchMock = vi.fn(async () => Response.json({
      refresh_token: "stored-refresh-token",
      id_token: idToken("unknownbuddies.parent@gmail.com"),
    }));
    vi.stubGlobal("fetch", fetchMock);
    const state = createMeetOAuthState();
    const r = await handleApi(
      new Request(`${ORIGIN}/api/google-meet/callback?code=abc&state=${state}`),
      ["google-meet", "callback"],
    );
    expect(r.status).toBe(200);
    const body = await r.text();
    expect(body).toContain("Google Meet connected — close this tab");
    expect(body).not.toContain("stored-refresh-token");
    expect(await getDb().getSetting(MEET_TOKEN_SETTING_KEY))
      .toBe("stored-refresh-token");
    // Code exchange used the exact registered redirect URI.
    const sent = new URLSearchParams(
      (fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1]
        .body as string,
    );
    expect(sent.get("grant_type")).toBe("authorization_code");
    expect(sent.get("redirect_uri")).toBe(`${ORIGIN}/api/google-meet/callback`);
  });

  it("callback: bad/expired state rejected, nothing stored", async () => {
    const fetchMock = vi.fn(async () => Response.json({}));
    vi.stubGlobal("fetch", fetchMock);
    for (const state of ["123.bad", createMeetOAuthState(Date.now() - 16 * 60_000)]) {
      const r = await handleApi(
        new Request(`${ORIGIN}/api/google-meet/callback?code=abc&state=${state}`),
        ["google-meet", "callback"],
      );
      expect(r.status).toBe(400);
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await getDb().getSetting(MEET_TOKEN_SETTING_KEY)).toBeNull();
  });

  it("callback: wrong Google account discarded, nothing stored", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({
      refresh_token: "someone-elses-token",
      id_token: idToken("someone.else@gmail.com"),
    })));
    const r = await handleApi(
      new Request(
        `${ORIGIN}/api/google-meet/callback?code=abc&state=${createMeetOAuthState()}`,
      ),
      ["google-meet", "callback"],
    );
    expect(r.status).toBe(403);
    expect(await r.text()).not.toContain("someone-elses-token");
    expect(await getDb().getSetting(MEET_TOKEN_SETTING_KEY)).toBeNull();
  });

  it("overwrite refused: stored token and env token both block start+callback", async () => {
    await getDb().setSettingIfAbsent(MEET_TOKEN_SETTING_KEY, "first-token");
    const start = await handleApi(
      new Request(`${ORIGIN}/api/google-meet/start`),
      ["google-meet", "start"],
    );
    expect(start.status).toBe(200);
    expect(await start.text()).toContain("already connected");
    const fetchMock = vi.fn(async () => Response.json({}));
    vi.stubGlobal("fetch", fetchMock);
    const cb = await handleApi(
      new Request(
        `${ORIGIN}/api/google-meet/callback?code=abc&state=${createMeetOAuthState()}`,
      ),
      ["google-meet", "callback"],
    );
    expect(cb.status).toBe(409);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await getDb().getSetting(MEET_TOKEN_SETTING_KEY)).toBe("first-token");

    await getDb().deleteSetting(MEET_TOKEN_SETTING_KEY);
    process.env.GOOGLE_MEET_REFRESH_TOKEN = "env-token";
    const cb2 = await handleApi(
      new Request(
        `${ORIGIN}/api/google-meet/callback?code=abc&state=${createMeetOAuthState()}`,
      ),
      ["google-meet", "callback"],
    );
    expect(cb2.status).toBe(409);
    expect(await getDb().getSetting(MEET_TOKEN_SETTING_KEY)).toBeNull();
  });

  it("room creation uses the stored token when env token is absent", async () => {
    await getDb().setSettingIfAbsent(MEET_TOKEN_SETTING_KEY, "stored-token");
    const calls: { url: string; body?: string }[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      calls.push({ url, body: init?.body as string | undefined });
      if (url.includes("oauth2.googleapis.com/token")) {
        return Response.json({ access_token: "access-1" });
      }
      if (init?.method === "DELETE") return new Response(null, { status: 204 });
      return Response.json({
        id: "evt1", hangoutLink: "https://meet.google.com/aaa-bbbb-ccc",
      });
    }));
    const link = await createGoogleMeetRoom("sess_test");
    expect(link).toBe("https://meet.google.com/aaa-bbbb-ccc");
    const tokenBody = new URLSearchParams(calls[0].body);
    expect(tokenBody.get("refresh_token")).toBe("stored-token");
    expect(tokenBody.get("grant_type")).toBe("refresh_token");
  });
});
