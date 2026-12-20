import { describe, expect, it } from "vitest";
import { boardCounts, isCountedOnline, matchingBuddies, requestView } from "../src/lib/board";
import { emptyState, refreshPresenceActivity, type AppState, type RequestRec } from "../src/lib/state";

function stateWith(): AppState {
  const s = emptyState();
  s.presence["u_a"] = { id: "u_a", code: "tea-111", country: "BD", skills: ["Programming"], available: true, lastSeen: Date.now() };
  s.presence["u_b"] = { id: "u_b", code: "moon-222", country: "BD", skills: ["Math"], available: true, lastSeen: Date.now() };
  const req: RequestRec = {
    id: "req_1", userId: "u_b", code: "moon-222", mode: "help-exchange", role: "seeker",
    topic: "Programming", topicNorm: "programming", lang: "both", scope: "worldwide",
    country: "BD", message: "", status: "open", createdAt: 1,
    expiresAt: Date.now() + 60000, notified: ["u_a"], notifiedCodes: ["tea-111"],
  };
  s.requests[req.id] = req;
  return s;
}

describe("self-exclusion on board / online / queue", () => {
  it("only person online sees 0 other buddies and not their own skill", () => {
    const s = emptyState();
    s.presence["u_a"] = { id: "u_a", code: "tea-111", country: "BD", skills: ["Programming"], available: true, lastSeen: Date.now() };
    const mine = boardCounts(s, "u_a");
    expect(mine.online).toBe(0);
    expect(mine.skills).toEqual([]);
    const others = boardCounts(s, "u_b");
    expect(others.online).toBe(1);
    expect(others.skills).toEqual([{ skill: "Programming", online: 1, waiting: 0, listed: 0, modes: [], friends: [] }]);
    expect(boardCounts(s).online).toBe(1); // anonymous public total
  });
  it("own open request is excluded from waiting and queue badges", () => {
    const s = stateWith();
    const forB = boardCounts(s, "u_b");
    expect(forB.online).toBe(1); // only A
    expect(forB.queueCounts).toEqual({});
    expect(forB.modeWaiting).toEqual({});
    expect(forB.skills.find((x) => x.skill === "Programming")?.waiting).toBe(0);
    const forA = boardCounts(s, "u_a");
    expect(forA.queueCounts).toEqual({ "help-exchange": { seeker: 1 } });
    expect(forA.modeWaiting).toEqual({ "help-exchange": 1 });
    // A does not see own Programming listing; B's Math + waiting Programming show
    expect(forA.skills.find((x) => x.skill === "Programming")?.online).toBe(0);
    expect(forA.skills.find((x) => x.skill === "Math")?.online).toBe(1);
  });
});

describe("matching buddies for finding stage", () => {
  it("seeker sees specific available skill listers, never self", () => {
    const s = stateWith();
    const m = matchingBuddies(s, {
      userId: "u_b", mode: "help-exchange", role: "seeker",
      topicNorm: "programming", scope: "worldwide", country: "BD",
    });
    expect(m).toEqual([{ id: "u_a", code: "tea-111" }]);
    const selfOnly = matchingBuddies(s, {
      userId: "u_a", mode: "help-exchange", role: "seeker",
      topicNorm: "programming", scope: "worldwide", country: "BD",
    });
    expect(selfOnly).toEqual([]);
  });
  it("helper sees open complementary seeker requests for the topic", () => {
    const s = stateWith();
    const m = matchingBuddies(s, {
      userId: "u_a", mode: "help-exchange", role: "helper",
      topicNorm: "programming", scope: "worldwide", country: "BD",
    });
    expect(m).toEqual([{ id: "u_b", code: "moon-222" }]);
  });
  it("requestView carries specific counts and notified codes", () => {
    const s = stateWith();
    const v = requestView(s, s.requests["req_1"]);
    expect(v.matchingOnline).toBe(1);
    expect(v.matchingCodes).toEqual(["tea-111"]);
    expect(v.notifiedCodes).toEqual(["tea-111"]);
    expect(v.neededRole).toBe("helper");
  });
});

describe("ghost online count: idle presence is not matchable online", () => {
  function seekerState(status: RequestRec["status"]): AppState {
    const s = emptyState();
    // Pure seeker: no listed skills, not Available, heartbeat presence only.
    s.presence["u_a"] = { id: "u_a", code: "tea-111", country: "BD", skills: [], available: false, activity: "idle", lastSeen: Date.now() };
    s.requests["req_1"] = {
      id: "req_1", userId: "u_a", code: "tea-111", mode: "help-exchange", role: "seeker",
      topic: "Programming", topicNorm: "programming", lang: "both", scope: "worldwide",
      country: "BD", message: "", status, createdAt: 1,
      expiresAt: Date.now() + 60000, notified: [], notifiedCodes: [],
    };
    return s;
  }
  it("open-request seeker counts online + queue for the other buddy", () => {
    const s = seekerState("open");
    refreshPresenceActivity(s, "u_a");
    expect(s.presence["u_a"].activity).toBe("matchable");
    const forB = boardCounts(s, "u_b");
    expect(forB.online).toBe(1);
    expect(forB.queueCounts).toEqual({ "help-exchange": { seeker: 1 } });
  });
  it("cancelled seeker drops to 0 online/queue/board while tab stays open idle", () => {
    const s = seekerState("cancelled");
    refreshPresenceActivity(s, "u_a");
    expect(s.presence["u_a"].activity).toBe("idle");
    const forB = boardCounts(s, "u_b");
    expect(forB.online).toBe(0);
    expect(forB.queueCounts).toEqual({});
    expect(forB.modeWaiting).toEqual({});
    expect(forB.skills).toEqual([]);
    // Site presence record remains, so friend online/invite still sees them.
    expect(Boolean(s.presence["u_a"])).toBe(true);
    expect(isCountedOnline(s, s.presence["u_a"])).toBe(false);
  });
  it("listed-but-unavailable skill stays visible as listed, not online", () => {
    const s = emptyState();
    s.presence["u_a"] = { id: "u_a", code: "tea-111", country: "BD", skills: ["Programming"], available: false, lastSeen: Date.now() };
    refreshPresenceActivity(s, "u_a");
    const board = boardCounts(s, "u_b");
    expect(board.online).toBe(0);
    // Never silently hidden: seekers see the skill exists, Available off.
    expect(board.skills).toEqual([
      { skill: "Programming", online: 0, waiting: 0, listed: 1, modes: [], friends: [] },
    ]);
  });
  it("genuinely Available helper stays counted after cancelling a search", () => {
    const s = seekerState("cancelled");
    s.presence["u_a"].skills = ["Programming"];
    s.presence["u_a"].available = true;
    refreshPresenceActivity(s, "u_a");
    expect(s.presence["u_a"].activity).toBe("matchable");
    const forB = boardCounts(s, "u_b");
    expect(forB.online).toBe(1);
    expect(forB.skills).toEqual([{ skill: "Programming", online: 1, waiting: 0, listed: 0, modes: [], friends: [] }]);
    expect(forB.queueCounts).toEqual({});
  });
  it("active session buddies count; ended session idle buddies do not", () => {
    const s = emptyState();
    s.presence["u_a"] = { id: "u_a", code: "tea-111", country: "BD", skills: [], available: false, lastSeen: Date.now() };
    s.sessions["sess_1"] = {
      id: "sess_1", a: "u_a", b: "u_b", aCode: "tea-111", bCode: "moon-222",
      mode: "help-exchange", topic: "Programming", lang: "both", scope: "worldwide",
      createdAt: 1, friendState: "none", activeBaseMs: 0, activeSince: 1,
      lastActivity: Date.now(), aTypingUntil: 0, bTypingUntil: 0, seenByA: 0, seenByB: 0,
    };
    expect(boardCounts(s, "u_b").online).toBe(1);
    s.sessions["sess_1"].endedAt = Date.now();
    refreshPresenceActivity(s, "u_a");
    expect(s.presence["u_a"].activity).toBe("idle");
    expect(boardCounts(s, "u_b").online).toBe(0);
  });
});

describe("live board already-friend flags", () => {
  it("flags listed buddies who are viewer friends, with code only", () => {
    const s = stateWith();
    const forB = boardCounts(s, "u_b", new Set(["u_a"]));
    expect(forB.skills.find((x) => x.skill === "Programming")?.friends)
      .toEqual([{ friendId: "u_a", code: "tea-111" }]);
    // Non-friend viewer sees no individual buddies on the board.
    const anon = boardCounts(s, "u_b");
    expect(anon.skills.every((x) => x.friends.length === 0)).toBe(true);
    // Never flag self.
    const forA = boardCounts(s, "u_a", new Set(["u_a", "u_b"]));
    expect(forA.skills.flatMap((x) => x.friends.map((f) => f.friendId))).not.toContain("u_a");
  });
  it("flags a friend waiting with an open request on that topic", () => {
    const s = stateWith();
    const forA = boardCounts(s, "u_a", new Set(["u_b"]));
    expect(forA.skills.find((x) => x.skill === "Programming")?.friends)
      .toEqual([{ friendId: "u_b", code: "moon-222" }]);
  });
});
