import { describe, expect, it } from "vitest";
import { handleApi } from "../src/lib/api";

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

const topic = () => `Prog-${Math.random().toString(36).slice(2, 9)}`;

async function presence(u: { token: string }, skills: string[], available: boolean) {
  const res = await handleApi(
    req("presence", { skills, available, tabId: "t1" }, u.token), ["presence"]);
  expect(res.status).toBe(200);
  return res.json();
}

async function search(u: { token: string }, t: string) {
  const res = await handleApi(req("requests",
    { mode: "help-exchange", role: "seeker", topic: t, message: "help" }, u.token),
    ["requests"]);
  expect(res.status).toBe(200);
  return res.json();
}

async function sync(u: { token: string }) {
  const res = await handleApi(req("sync", undefined, u.token), ["sync"]);
  expect(res.status).toBe(200);
  return res.json();
}

describe("helper notification / 0-notified honesty", () => {
  it("distinct helper listed + Available is notified and sees pending notice", async () => {
    const helper = await makeIdentity();
    const seeker = await makeIdentity();
    const t = topic();
    await presence(helper, [t], true);
    const r = await search(seeker, t);
    expect(r.matchingOnline).toBe(1);
    expect(r.notified).toBe(1);
    expect(r.notifiedCodes).toEqual([helper.code]);
    expect(r.hint).toBeNull();
    // State-derived notice survives reload: every sync carries it while open.
    const s1 = await sync(helper);
    expect(s1.pendingNotices).toHaveLength(1);
    expect(s1.pendingNotices[0].topic).toBe(t);
    const s2 = await sync(helper);
    expect(s2.pendingNotices).toHaveLength(1);
  });

  it("same identity in both windows: 0 notified with hint=self", async () => {
    const u = await makeIdentity();
    const t = topic();
    await presence(u, [t], true);
    const r = await search(u, t);
    expect(r.notified).toBe(0);
    expect(r.hint).toBe("self");
    const s = await sync(u);
    expect(s.myRequest.hint).toBe("self");
    expect(s.pendingNotices).toHaveLength(0);
  });

  it("listed but Available off: 0 notified with hint=not-available", async () => {
    const helper = await makeIdentity();
    const seeker = await makeIdentity();
    const t = topic();
    await presence(helper, [t], false);
    const r = await search(seeker, t);
    expect(r.notified).toBe(0);
    expect(r.hint).toBe("not-available");
    // Turning Available on while the request is open notifies the helper.
    await presence(helper, [t], true);
    const s = await sync(helper);
    expect(s.pendingNotices).toHaveLength(1);
  });

  it("nobody listed: hint=none", async () => {
    const seeker = await makeIdentity();
    const r = await search(seeker, topic());
    expect(r.notified).toBe(0);
    expect(r.hint).toBe("none");
  });
});
