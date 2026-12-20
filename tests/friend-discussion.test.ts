import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  FRIEND_DISCUSSION_MS, FRIEND_DISCUSSION_TOPIC, FRIEND_DISCUSSION_WARNING_MS,
} from "../shared/constants";
import { handleApi } from "../src/lib/api";
import { getDb } from "../src/lib/db";
import {
  discussionRemainingMs, emptyState, expireFriendDiscussions,
  isDiscussionWarning, pruneState, type SessionRec,
} from "../src/lib/state";
import { mutate, readState } from "../src/lib/store";

const T0 = 1_700_000_000_000;

function session(overrides: Partial<SessionRec> = {}): SessionRec {
  return {
    id: "sess_test", a: "u_a", b: "u_b", aCode: "river-111", bCode: "moon-222",
    mode: "help-exchange", topic: FRIEND_DISCUSSION_TOPIC, lang: "both",
    scope: "worldwide", createdAt: T0, friendChat: true,
    expiresAt: T0 + FRIEND_DISCUSSION_MS, friendState: "friends",
    activeBaseMs: 120_000, activeSince: T0, lastActivity: T0,
    aTypingUntil: 0, bTypingUntil: 0, seenByA: 0, seenByB: 0,
    ...overrides,
  };
}

describe("Friend's Discussion lifetime (unit)", () => {
  it("is a fixed 30 minutes with a 5-minute warning window", () => {
    expect(FRIEND_DISCUSSION_MS).toBe(30 * 60_000);
    expect(FRIEND_DISCUSSION_WARNING_MS).toBe(5 * 60_000);
    const sess = session();
    expect(discussionRemainingMs(sess, T0)).toBe(FRIEND_DISCUSSION_MS);
    expect(isDiscussionWarning(sess, T0)).toBe(false);
    // Exactly 5:00 left: warning on. 5:00.001 left: still off.
    expect(isDiscussionWarning(sess, sess.expiresAt! - FRIEND_DISCUSSION_WARNING_MS)).toBe(true);
    expect(isDiscussionWarning(sess, sess.expiresAt! - FRIEND_DISCUSSION_WARNING_MS - 1)).toBe(false);
    expect(isDiscussionWarning(sess, sess.expiresAt!)).toBe(false);
  });

  it("expires at 30:00, purges messages, keeps an ended tombstone", () => {
    const s = emptyState();
    const sess = session();
    s.sessions[sess.id] = sess;
    s.messages[sess.id] = [{
      id: "m_1", sessionId: sess.id, from: "u_a", kind: "text", text: "hi", at: T0,
    }];
    // One millisecond early: untouched, activity does not extend expiry.
    sess.lastActivity = sess.expiresAt! - 1;
    expect(expireFriendDiscussions(s, sess.expiresAt! - 1)).toEqual([]);
    expect(s.messages[sess.id]).toHaveLength(1);
    // At expiry: closed + purged.
    const expired = expireFriendDiscussions(s, sess.expiresAt!);
    expect(expired).toHaveLength(1);
    expect(sess.endedAt).toBe(sess.expiresAt);
    expect(sess.endReason).toBe("time_expired");
    expect(s.messages[sess.id]).toBeUndefined();
    // Idempotent: a second pass expires nothing new.
    expect(expireFriendDiscussions(s, sess.expiresAt! + 60_000)).toEqual([]);
  });

  it("normal matched sessions have no discussion expiry", () => {
    const s = emptyState();
    const sess = session({
      id: "sess_normal", friendChat: undefined, expiresAt: undefined,
      topic: "Programming", friendState: "none",
    });
    s.sessions[sess.id] = sess;
    s.messages[sess.id] = [{
      id: "m_1", sessionId: sess.id, from: "u_a", kind: "text", text: "hi", at: T0,
    }];
    pruneState(s, T0 + FRIEND_DISCUSSION_MS + 60_000);
    expect(sess.endedAt).toBeUndefined();
    expect(s.messages[sess.id]).toHaveLength(1);
    expect(discussionRemainingMs(sess, T0)).toBeNull();
    expect(isDiscussionWarning(sess, T0)).toBe(false);
  });
});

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
  const res = await handleApi(req("identity", { ageBand: "18+", rulesConfirmed: true }), ["identity"]);
  expect(res.status).toBe(200);
  return res.json() as Promise<{ id: string; token: string; code: string }>;
}

async function sync(token: string, sessionId: string) {
  const res = await handleApi(req(`sync?sessionId=${sessionId}`, undefined, token), ["sync"]);
  expect(res.status).toBe(200);
  return res.json();
}

describe("Friend's Discussion lifetime (API)", () => {
  it("invite-accept opens a 30-minute discussion; warning, auto-close, purge, rejection", async () => {
    const a = await makeIdentity();
    const b = await makeIdentity();
    await getDb().addFriendship(a.id, b.id, "help-exchange", "Programming");
    // B must be present for the invite to land.
    await handleApi(req("presence", { skills: [], available: false }, b.token), ["presence"]);
    const invite = await handleApi(req("friends/invite", { friendId: b.id }, a.token), ["friends", "invite"]);
    expect((await invite.json()).online).toBe(true);

    const before = Date.now();
    const accept = await handleApi(req("friends/invite-accept", { fromId: a.id }, b.token), ["friends", "invite-accept"]);
    expect(accept.status).toBe(200);
    const opened = await accept.json();
    expect(opened.topic).toBe("Friend's Discussion");
    expect(opened.friendChat).toBe(true);
    expect(opened.expiresAt).toBeGreaterThanOrEqual(before + FRIEND_DISCUSSION_MS);
    expect(opened.expiresAt).toBeLessThanOrEqual(Date.now() + FRIEND_DISCUSSION_MS);
    expect(opened.remainingMs).toBeGreaterThan(FRIEND_DISCUSSION_MS - 5_000);
    const sessionId = opened.sessionId as string;

    // Both sides see the discussion fields; no warning yet.
    for (const user of [a, b]) {
      const d = await sync(user.token, sessionId);
      expect(d.session.topic).toBe("Friend's Discussion");
      expect(d.session.friendChat).toBe(true);
      expect(d.session.ended).toBe(false);
      expect(d.session.warning).toBe(false);
      expect(d.session.remainingMs).toBeGreaterThan(29 * 60_000);
    }

    // Messages flow while open.
    const msg = await handleApi(
      req(`sessions/${sessionId}/message`, { kind: "text", text: "hello friend" }, a.token),
      ["sessions", sessionId, "message"],
    );
    expect(msg.status).toBe(200);
    expect((await sync(b.token, sessionId)).messages).toHaveLength(1);

    // Move expiry into the final 5 minutes: warning on for both sides.
    await mutate((s) => { s.sessions[sessionId].expiresAt = Date.now() + 4 * 60_000; });
    for (const user of [a, b]) {
      const d = await sync(user.token, sessionId);
      expect(d.session.warning).toBe(true);
      expect(d.session.remainingMs).toBeLessThanOrEqual(FRIEND_DISCUSSION_WARNING_MS);
      expect(d.session.ended).toBe(false);
    }

    // Time done: next poll closes it for both, messages purged server-side.
    await mutate((s) => { s.sessions[sessionId].expiresAt = Date.now() - 1; });
    for (const user of [a, b]) {
      const d = await sync(user.token, sessionId);
      expect(d.session.ended).toBe(true);
      expect(d.session.endReason).toBe("time_expired");
      expect(d.session.remainingMs).toBe(0);
      expect(d.messages).toEqual([]);
    }
    const state = await readState();
    expect(state.messages[sessionId]).toBeUndefined();
    expect(state.sessions[sessionId].endReason).toBe("time_expired");

    // Sending after expiry is rejected with the plain-English message.
    const late = await handleApi(
      req(`sessions/${sessionId}/message`, { kind: "text", text: "still here?" }, a.token),
      ["sessions", sessionId, "message"],
    );
    expect(late.status).toBe(409);
    expect((await late.json()).error).toContain("Friend's Discussion has ended");

    // Inviting again opens a fresh 30-minute conversation.
    await handleApi(req("presence", { skills: [], available: false }, b.token), ["presence"]);
    await handleApi(req("friends/invite", { friendId: b.id }, a.token), ["friends", "invite"]);
    const again = await handleApi(req("friends/invite-accept", { fromId: a.id }, b.token), ["friends", "invite-accept"]);
    const reopened = await again.json();
    expect(reopened.sessionId).not.toBe(sessionId);
    expect(reopened.remainingMs).toBeGreaterThan(FRIEND_DISCUSSION_MS - 5_000);
    expect((await sync(a.token, reopened.sessionId)).session.ended).toBe(false);
  });
});

describe("pure-English wording audit", () => {
  it("no slang transliteration remains in user-facing source", () => {
    const roots = ["src", "shared", "README.md"];
    const banned = /add[a]/i; // split so this test file stays clean too
    const offenders: string[] = [];
    const walk = (path: string) => {
      if (statSync(path).isDirectory()) {
        for (const name of readdirSync(path)) walk(join(path, name));
      } else if (/\.(ts|tsx|css|md)$/.test(path)) {
        if (banned.test(readFileSync(path, "utf8"))) offenders.push(path);
      }
    };
    for (const root of roots) walk(root);
    expect(offenders).toEqual([]);
    expect(FRIEND_DISCUSSION_TOPIC).toBe("Friend's Discussion");
  });
});
