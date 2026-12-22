import { afterEach, describe, expect, it } from "vitest";
import { handleApi } from "../src/lib/api";
import { getDb } from "../src/lib/db";
import { __setMeetCreatorForTests } from "../src/lib/google-meet";
import { claimMeetLink, type SessionRec } from "../src/lib/state";
import { mutate, readState } from "../src/lib/store";

function req(path: string, body?: unknown, token?: string): Request {
  return new Request(`http://localhost/api/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}
async function identity() {
  const r = await handleApi(req("identity", { ageBand: "18+", rulesConfirmed: true }), ["identity"]);
  expect(r.status).toBe(200);
  return r.json() as Promise<{ id: string; token: string }>;
}
async function friendSession() {
  const a = await identity(); const b = await identity();
  await getDb().addFriendship(a.id, b.id, "help-exchange", "Programming");
  await handleApi(req("presence", { skills: [], available: false }, b.token), ["presence"]);
  await handleApi(req("friends/invite", { friendId: b.id }, a.token), ["friends", "invite"]);
  const accept = await handleApi(req("friends/invite-accept", { fromId: a.id }, b.token), ["friends", "invite-accept"]);
  const { sessionId } = await accept.json();
  expect(sessionId).toBeTruthy();
  return { a, b, sessionId };
}
afterEach(() => __setMeetCreatorForTests(null));

describe("server-created shared Meet room", () => {
  it("claimMeetLink: first wins, second reuses", () => {
    const sess = { id: "s" } as SessionRec;
    expect(claimMeetLink(sess, "a", "https://meet.google.com/aaa-bbbb-ccc"))
      .toEqual({ link: "https://meet.google.com/aaa-bbbb-ccc", created: true });
    expect(claimMeetLink(sess, "b", "https://meet.google.com/xxx-yyyy-zzz"))
      .toEqual({ link: "https://meet.google.com/aaa-bbbb-ccc", created: false });
  });

  it("unconfigured: clear setup error, no card, no fake link", async () => {
    const { a, sessionId } = await friendSession();
    const r = await handleApi(req(`sessions/${sessionId}/message`, { kind: "meet" }, a.token),
      ["sessions", sessionId, "message"]);
    expect(r.status).toBe(503);
    expect((await r.json()).code).toBe("MEET_NOT_CONFIGURED");
    const state = await readState();
    expect((state.messages[sessionId] || []).filter((m) => m.kind === "meet")).toHaveLength(0);
    expect(state.sessions[sessionId].meetLink).toBeUndefined();
    await mutate((s) => { delete s.sessions[sessionId]; delete s.messages[sessionId]; });
  });

  it("concurrent red-button clicks -> ONE Google room, ONE card, both same link", async () => {
    let creations = 0;
    __setMeetCreatorForTests(async () => {
      creations++;
      await new Promise((r) => setTimeout(r, 50));
      return "https://meet.google.com/aaa-bbbb-ccc";
    });
    const { a, b, sessionId } = await friendSession();
    const [r1, r2] = await Promise.all([
      handleApi(req(`sessions/${sessionId}/message`, { kind: "meet" }, a.token), ["sessions", sessionId, "message"]),
      handleApi(req(`sessions/${sessionId}/message`, { kind: "meet" }, b.token), ["sessions", sessionId, "message"]),
    ]);
    expect(r1.status).toBe(200); expect(r2.status).toBe(200);
    const j1 = await r1.json(); const j2 = await r2.json();
    expect(j1.meetLink).toBe("https://meet.google.com/aaa-bbbb-ccc");
    expect(j2.meetLink).toBe(j1.meetLink);
    expect(creations).toBe(1);
    expect([j1.reused, j2.reused].sort()).toEqual([false, true]);

    const r3 = await handleApi(req(`sessions/${sessionId}/message`, { kind: "meet" }, a.token),
      ["sessions", sessionId, "message"]);
    expect((await r3.json()).meetLink).toBe(j1.meetLink);
    expect(creations).toBe(1);

    const state = await readState();
    const meets = (state.messages[sessionId] || []).filter((m) => m.kind === "meet");
    expect(meets).toHaveLength(1);
    expect(meets[0].text).toBe(j1.meetLink);
    for (const u of [a, b]) {
      const s = await handleApi(req(`sync?sessionId=${sessionId}`, undefined, u.token), ["sync"]);
      expect((await s.json()).session.meetLink).toBe(j1.meetLink);
    }
    await mutate((s) => { delete s.sessions[sessionId]; delete s.messages[sessionId]; });
  });
});
