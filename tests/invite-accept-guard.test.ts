import { describe, expect, it } from "vitest";
import { handleApi } from "../src/lib/api";
import { getDb } from "../src/lib/db";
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

async function friendPair() {
  const a = await makeIdentity();
  const b = await makeIdentity();
  await getDb().addFriendship(a.id, b.id, "help-exchange", "Programming");
  return { a, b };
}

async function pairDiscussions(x: string, y: string) {
  const s = await readState();
  return Object.values(s.sessions).filter((sess) =>
    sess.friendChat &&
    ((sess.a === x && sess.b === y) || (sess.a === y && sess.b === x)));
}

describe("invite-accept guard", () => {
  it("uninvited accept is blocked with 409 and creates no session", async () => {
    const { a, b } = await friendPair();
    const res = await handleApi(
      req("friends/invite-accept", { fromId: a.id }, b.token),
      ["friends", "invite-accept"],
    );
    expect(res.status).toBe(409);
    expect((await res.json()).error).toContain("no longer available");
    expect(await pairDiscussions(a.id, b.id)).toHaveLength(0);
  });

  it("wrong-direction accept is blocked (inviter cannot accept own invite)", async () => {
    const { a, b } = await friendPair();
    await handleApi(req("friends/invite", { friendId: b.id }, a.token), ["friends", "invite"]);
    const res = await handleApi(
      req("friends/invite-accept", { fromId: b.id }, a.token),
      ["friends", "invite-accept"],
    );
    expect(res.status).toBe(409);
    expect(await pairDiscussions(a.id, b.id)).toHaveLength(0);
    // The real invite is untouched: B can still accept it.
    const ok = await handleApi(
      req("friends/invite-accept", { fromId: a.id }, b.token),
      ["friends", "invite-accept"],
    );
    expect(ok.status).toBe(200);
  });

  it("expired invite accept is blocked with 409 and creates no session", async () => {
    const { a, b } = await friendPair();
    await handleApi(req("friends/invite", { friendId: b.id }, a.token), ["friends", "invite"]);
    await mutate((s) => {
      for (const ev of s.inbox[b.id] || []) {
        if (ev.type === "friend_invite") ev.data.expiresAt = Date.now() - 1;
      }
    });
    const res = await handleApi(
      req("friends/invite-accept", { fromId: a.id }, b.token),
      ["friends", "invite-accept"],
    );
    expect(res.status).toBe(409);
    expect(await pairDiscussions(a.id, b.id)).toHaveLength(0);
  });

  it("double-accept returns the same discussion, never a duplicate", async () => {
    const { a, b } = await friendPair();
    await handleApi(req("friends/invite", { friendId: b.id }, a.token), ["friends", "invite"]);
    const first = await handleApi(
      req("friends/invite-accept", { fromId: a.id }, b.token),
      ["friends", "invite-accept"],
    );
    expect(first.status).toBe(200);
    const firstBody = await first.json();
    const second = await handleApi(
      req("friends/invite-accept", { fromId: a.id }, b.token),
      ["friends", "invite-accept"],
    );
    expect(second.status).toBe(200);
    expect((await second.json()).sessionId).toBe(firstBody.sessionId);
    expect(await pairDiscussions(a.id, b.id)).toHaveLength(1);
  });

  it("queued offline invite still accepts into a 30-minute discussion", async () => {
    const { a, b } = await friendPair();
    // B has no presence: invite queues with expiry instead of dropping.
    const invite = await handleApi(
      req("friends/invite", { friendId: b.id }, a.token), ["friends", "invite"],
    );
    const inviteBody = await invite.json();
    expect(inviteBody.queued).toBe(true);
    expect(inviteBody.online).toBe(false);
    const accept = await handleApi(
      req("friends/invite-accept", { fromId: a.id }, b.token),
      ["friends", "invite-accept"],
    );
    expect(accept.status).toBe(200);
    const opened = await accept.json();
    expect(opened.topic).toBe("Friend's Discussion");
    expect(opened.remainingMs).toBeGreaterThan(29 * 60_000);
    expect(await pairDiscussions(a.id, b.id)).toHaveLength(1);
  });
});
