import { describe, expect, it } from "vitest";
import { handleApi } from "../src/lib/api";
import { mutate, readState } from "../src/lib/store";

function req(path: string, body?: unknown, token?: string): Request {
  return new Request(`http://localhost/api/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function makeIdentity() {
  const res = await handleApi(
    req("identity", { ageBand: "18+", rulesConfirmed: true }), ["identity"],
  );
  expect(res.status).toBe(200);
  return res.json() as Promise<{ id: string; token: string; code: string }>;
}

const topic = () => `dismiss-${Math.random().toString(36).slice(2, 9)}`;

/** Two users matched in a chat whose 2:00 friend clock is already done. */
async function unlockedChat() {
  const a = await makeIdentity();
  const b = await makeIdentity();
  const t = topic();
  await handleApi(req("requests",
    { mode: "help-exchange", role: "seeker", topic: t }, a.token), ["requests"]);
  const matched = await handleApi(req("requests",
    { mode: "help-exchange", role: "helper", topic: t }, b.token), ["requests"]);
  const { sessionId } = await matched.json();
  expect(sessionId).toBeTruthy();
  await mutate((s) => {
    const sess = s.sessions[sessionId];
    sess.activeBaseMs = 121_000;
    sess.activeSince = Date.now();
  });
  return { a, b, sessionId };
}

async function syncSession(u: { token: string }, sessionId: string) {
  const res = await handleApi(
    new Request(`http://localhost/api/sync?sessionId=${sessionId}`, {
      headers: { Authorization: `Bearer ${u.token}` },
    }), ["sync"]);
  expect(res.status).toBe(200);
  return (await res.json()).session;
}

describe("friend prompt Not now dismissal", () => {
  it("dismiss persists across polls for the dismisser only", async () => {
    const { a, b, sessionId } = await unlockedChat();
    expect((await syncSession(a, sessionId)).friendState).toBe("none");

    const res = await handleApi(
      req(`sessions/${sessionId}/friend`, { action: "dismiss" }, a.token),
      ["sessions", sessionId, "friend"]);
    expect(res.status).toBe(200);

    // Several polls (and a reload = fresh sync) later: still dismissed,
    // so the prompt can never re-pop for A. B is unaffected.
    for (let i = 0; i < 3; i++) {
      expect((await syncSession(a, sessionId)).friendState).toBe("dismissed");
    }
    expect((await syncSession(b, sessionId)).friendState).toBe("none");
  });

  it("quiet option still works: dismissed user can request, buddy accepts", async () => {
    const { a, b, sessionId } = await unlockedChat();
    await handleApi(req(`sessions/${sessionId}/friend`, { action: "dismiss" }, a.token),
      ["sessions", sessionId, "friend"]);
    const ask = await handleApi(
      req(`sessions/${sessionId}/friend`, { action: "request" }, a.token),
      ["sessions", sessionId, "friend"]);
    expect(ask.status).toBe(200);
    expect((await syncSession(b, sessionId)).friendState).toBe("incoming");
    const accept = await handleApi(
      req(`sessions/${sessionId}/friend`, { action: "accept" }, b.token),
      ["sessions", sessionId, "friend"]);
    expect(accept.status).toBe(200);
    expect((await syncSession(a, sessionId)).friendState).toBe("friends");
  });

  it("buddy asking after my dismiss still shows incoming to me", async () => {
    const { a, b, sessionId } = await unlockedChat();
    await handleApi(req(`sessions/${sessionId}/friend`, { action: "dismiss" }, a.token),
      ["sessions", sessionId, "friend"]);
    await handleApi(req(`sessions/${sessionId}/friend`, { action: "request" }, b.token),
      ["sessions", sessionId, "friend"]);
    expect((await syncSession(a, sessionId)).friendState).toBe("incoming");
  });

  it("a new session with a new buddy prompts again (dismissal is per session)", async () => {
    const { a, sessionId } = await unlockedChat();
    await handleApi(req(`sessions/${sessionId}/friend`, { action: "dismiss" }, a.token),
      ["sessions", sessionId, "friend"]);
    await handleApi(req(`sessions/${sessionId}/end`, {}, a.token),
      ["sessions", sessionId, "end"]);
    const c = await makeIdentity();
    const t = topic();
    await handleApi(req("requests",
      { mode: "help-exchange", role: "seeker", topic: t }, a.token), ["requests"]);
    const matched = await handleApi(req("requests",
      { mode: "help-exchange", role: "helper", topic: t }, c.token), ["requests"]);
    const { sessionId: sid2 } = await matched.json();
    await mutate((s) => {
      s.sessions[sid2].activeBaseMs = 121_000;
      s.sessions[sid2].activeSince = Date.now();
    });
    expect((await syncSession(a, sid2)).friendState).toBe("none");
  });
});

describe("no-op mutations do not rewrite state (poll contention)", () => {
  it("repeat seen with nothing new leaves state version untouched", async () => {
    const { a, b, sessionId } = await unlockedChat();
    await handleApi(req(`sessions/${sessionId}/message`,
      { kind: "text", text: "hello buddy" }, b.token),
      ["sessions", sessionId, "message"]);
    await handleApi(req(`sessions/${sessionId}/seen`, {}, a.token),
      ["sessions", sessionId, "seen"]);
    const v1 = (await readState()).version;
    for (let i = 0; i < 3; i++) {
      await handleApi(req(`sessions/${sessionId}/seen`, {}, a.token),
        ["sessions", sessionId, "seen"]);
    }
    expect((await readState()).version).toBe(v1);
    // Seen still recorded for the peer.
    expect((await syncSession(b, sessionId)).peerSeenAt).toBeGreaterThan(0);
  });

  it("unchanged presence heartbeat leaves state version untouched", async () => {
    const u = await makeIdentity();
    const beat = () => handleApi(req("presence",
      { skills: ["Programming"], available: true, tabId: "tab1" }, u.token),
      ["presence"]);
    await beat();
    const v1 = (await readState()).version;
    await beat();
    await beat();
    expect((await readState()).version).toBe(v1);
  });
});
