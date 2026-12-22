import { describe, expect, it } from "vitest";
import { handleApi } from "../src/lib/api";
import { getDb } from "../src/lib/db";
import { claimMeetLink, type SessionRec } from "../src/lib/state";
import { mutate, readState } from "../src/lib/store";
import { createVideoRoomUrl, isVideoRoomUrl } from "../src/lib/video-room";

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
const ROOM_RE = /^https:\/\/meet\.jit\.si\/UnknownBuddy-[A-Za-z0-9_-]{32}#config\.prejoinConfig\.enabled=false&config\.prejoinPageEnabled=false&userInfo\.displayName=%22Buddy%22$/;

describe("instant shared video room (Jitsi, no host admission)", () => {
  it("room names: 192-bit token format, unique per mint", () => {
    const urls = new Set(Array.from({ length: 200 }, () => createVideoRoomUrl()));
    expect(urls.size).toBe(200);
    for (const u of urls) {
      expect(u).toMatch(ROOM_RE);
      expect(isVideoRoomUrl(u)).toBe(true);
    }
    expect(isVideoRoomUrl("https://meet.google.com/aaa-bbbb-ccc")).toBe(false);
    expect(isVideoRoomUrl("https://meet.jit.si/UnknownBuddy-short")).toBe(false);
    expect(isVideoRoomUrl(undefined)).toBe(false);
  });

  it("claimMeetLink: first wins, second reuses; force replaces legacy", () => {
    const sess = { id: "s" } as SessionRec;
    const room = createVideoRoomUrl();
    expect(claimMeetLink(sess, "a", room)).toEqual({ link: room, created: true });
    expect(claimMeetLink(sess, "b", createVideoRoomUrl()))
      .toEqual({ link: room, created: false });
    const legacy = { id: "s2", meetLink: "https://meet.google.com/aaa-bbbb-ccc" } as SessionRec;
    expect(claimMeetLink(legacy, "a", room, true)).toEqual({ link: room, created: true });
  });

  it("concurrent red-button clicks -> ONE room, ONE card, both same link", async () => {
    const { a, b, sessionId } = await friendSession();
    const [r1, r2] = await Promise.all([
      handleApi(req(`sessions/${sessionId}/message`, { kind: "meet" }, a.token), ["sessions", sessionId, "message"]),
      handleApi(req(`sessions/${sessionId}/message`, { kind: "meet" }, b.token), ["sessions", sessionId, "message"]),
    ]);
    expect(r1.status).toBe(200); expect(r2.status).toBe(200);
    const j1 = await r1.json(); const j2 = await r2.json();
    expect(j1.meetLink).toMatch(ROOM_RE);
    expect(j2.meetLink).toBe(j1.meetLink);
    expect([j1.reused, j2.reused].sort()).toEqual([false, true]);

    // Repeat click reuses the same room, still one card.
    const r3 = await handleApi(req(`sessions/${sessionId}/message`, { kind: "meet" }, a.token),
      ["sessions", sessionId, "message"]);
    const j3 = await r3.json();
    expect(j3.meetLink).toBe(j1.meetLink);
    expect(j3.reused).toBe(true);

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

  it("legacy Google Meet link in a live session is replaced by an instant room, one card", async () => {
    const { a, b, sessionId } = await friendSession();
    await mutate((s) => {
      s.sessions[sessionId].meetLink = "https://meet.google.com/aaa-bbbb-ccc";
      s.sessions[sessionId].meetBy = a.id;
      (s.messages[sessionId] ||= []).push({
        id: "m_legacy", sessionId, from: a.id, kind: "meet",
        text: "https://meet.google.com/aaa-bbbb-ccc", at: Date.now(),
      });
    });
    const r = await handleApi(req(`sessions/${sessionId}/message`, { kind: "meet" }, b.token),
      ["sessions", sessionId, "message"]);
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(j.meetLink).toMatch(ROOM_RE);
    expect(j.reused).toBe(false);
    const state = await readState();
    const meets = (state.messages[sessionId] || []).filter((m) => m.kind === "meet");
    expect(meets).toHaveLength(1);
    expect(meets[0].text).toBe(j.meetLink);
    await mutate((s) => { delete s.sessions[sessionId]; delete s.messages[sessionId]; });
  });
});
