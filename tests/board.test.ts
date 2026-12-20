import { describe, expect, it } from "vitest";
import { boardCounts, matchingBuddies, requestView } from "../src/lib/board";
import { emptyState, type AppState, type RequestRec } from "../src/lib/state";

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
    expect(others.skills).toEqual([{ skill: "Programming", online: 1, waiting: 0, modes: [] }]);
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
