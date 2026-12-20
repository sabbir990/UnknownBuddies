import { describe, expect, it } from "vitest";
import {
  emptyState, isExpiredFriendInvite, pruneState, queueFriendInvite,
  removePresenceTab, touchPresenceTab, FRIEND_INVITE_TTL_MS,
} from "../src/lib/state";
import { boardCounts } from "../src/lib/board";

describe("per-tab presence (tab close / reopen)", () => {
  it("closing one tab keeps identity online while another tab is open", () => {
    const s = emptyState();
    const now = Date.now();
    s.presence["u_b"] = { id: "u_b", code: "moon-222", country: null, skills: [], available: false, lastSeen: now };
    touchPresenceTab(s.presence["u_b"], "tab_1", now);
    touchPresenceTab(s.presence["u_b"], "tab_2", now);
    expect(removePresenceTab(s, "u_b", "tab_1", now)).toBe(false);
    expect(s.presence["u_b"]).toBeTruthy();
    expect(removePresenceTab(s, "u_b", "tab_2", now)).toBe(true);
    expect(s.presence["u_b"]).toBeUndefined();
  });
  it("reopening in a new tab restores presence; stale tabs prune", () => {
    const s = emptyState();
    const now = Date.now();
    s.presence["u_b"] = { id: "u_b", code: "moon-222", country: null, skills: ["Math"], available: true, lastSeen: now - 120_000, tabs: { tab_old: now - 120_000 } };
    touchPresenceTab(s.presence["u_b"], "tab_new", now);
    pruneState(s, now);
    expect(s.presence["u_b"]?.tabs).toEqual({ tab_new: now });
    expect(boardCounts(s, "u_a").online).toBe(1);
  });
  it("idle site presence is friend-visible but not board-matchable", () => {
    const s = emptyState();
    const now = Date.now();
    s.presence["u_b"] = { id: "u_b", code: "moon-222", country: null, skills: [], available: false, lastSeen: now };
    touchPresenceTab(s.presence["u_b"], "tab_new", now);
    expect(s.presence["u_b"]).toBeTruthy(); // friend online check
    expect(boardCounts(s, "u_a").online).toBe(0); // ghost-online rule kept
  });
});

describe("queued friend invites", () => {
  it("queues with expiry even when presence is missing, honest online=false", () => {
    const s = emptyState();
    const notify = new Set<string>();
    const now = Date.now();
    const r = queueFriendInvite(s, { id: "u_a", code: "tea-111" }, "u_b", "Friend's Discussion", notify, now);
    expect(r).toEqual({ online: false, queued: true, expiresAt: now + FRIEND_INVITE_TTL_MS });
    expect(s.inbox["u_b"]).toHaveLength(1);
    expect(s.inbox["u_b"][0].type).toBe("friend_invite");
    expect(isExpiredFriendInvite(s.inbox["u_b"][0], now + 1000)).toBe(false);
    expect(isExpiredFriendInvite(s.inbox["u_b"][0], now + FRIEND_INVITE_TTL_MS + 1)).toBe(true);
  });
  it("repeat invite replaces pending one; online friend reports online=true", () => {
    const s = emptyState();
    const now = Date.now();
    s.presence["u_b"] = { id: "u_b", code: "moon-222", country: null, skills: [], available: false, lastSeen: now };
    const notify = new Set<string>();
    queueFriendInvite(s, { id: "u_a", code: "tea-111" }, "u_b", "Friend's Discussion", notify, now);
    const r = queueFriendInvite(s, { id: "u_a", code: "tea-111" }, "u_b", "Friend's Discussion", notify, now + 1000);
    expect(r.online).toBe(true);
    expect(s.inbox["u_b"].filter((e) => e.type === "friend_invite")).toHaveLength(1);
  });
});
