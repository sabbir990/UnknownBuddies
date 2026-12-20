import { describe, expect, it } from "vitest";
import { boardCounts } from "../src/lib/board";
import { emptyState, pruneState, PRESENCE_TTL_MS } from "../src/lib/state";

function helper(s: ReturnType<typeof emptyState>, id: string, skill: string, lastSeen = Date.now()) {
  s.presence[id] = {
    id, code: `${id}-code`, country: null, skills: [skill],
    available: true, lastSeen,
  };
}

describe("Live Board skill counts (3 Programming helpers)", () => {
  it("distinct helpers aggregate: viewer sees 3, a helper sees 2 (self excluded)", () => {
    const s = emptyState();
    helper(s, "u_1", "Programming");
    helper(s, "u_2", "Programming");
    // Case differences are the same skill, not a separate row.
    helper(s, "u_3", "programming");

    const viewer = boardCounts(s, "u_viewer");
    expect(viewer.skills).toHaveLength(1);
    expect(viewer.skills[0].online).toBe(3);
    expect(viewer.online).toBe(3);

    const asHelper = boardCounts(s, "u_1");
    expect(asHelper.skills[0].online).toBe(2);
    expect(asHelper.online).toBe(2);
  });

  it("background-window helper survives throttled heartbeat, then expires", () => {
    const s = emptyState();
    const now = Date.now();
    // Chrome wakes hidden-window timers about once a minute; a helper
    // 65s since last heartbeat is still open and must stay listed.
    helper(s, "u_bg", "Programming", now - 65_000);
    pruneState(s, now);
    expect(boardCounts(s, "u_viewer").skills[0]?.online).toBe(1);

    // Past the grace period with no heartbeat: genuinely gone.
    pruneState(s, now - 65_000 + PRESENCE_TTL_MS + 1_000);
    expect(s.presence["u_bg"]).toBeUndefined();
    expect(boardCounts(s, "u_viewer").skills).toHaveLength(0);
  });
});

describe("friend + non-friend helpers all show on Live Board", () => {
  it("friend available + 2 non-friends listed (one Available off) = all visible", () => {
    const s = emptyState();
    helper(s, "u_friend", "Programming");
    helper(s, "u_a", "Programming");
    // Non-friend who listed the skill but never turned Available on:
    // previously vanished entirely, leaving only the friend showing.
    s.presence["u_b"] = {
      id: "u_b", code: "u_b-code", country: null, skills: ["Programming"],
      available: false, lastSeen: Date.now(),
    };
    const viewer = boardCounts(s, "u_viewer", new Set(["u_friend"]));
    expect(viewer.skills).toHaveLength(1);
    expect(viewer.skills[0].online).toBe(2);
    expect(viewer.skills[0].listed).toBe(1);
    expect(viewer.skills[0].friends).toEqual([{ friendId: "u_friend", code: "u_friend-code" }]);
  });
});

describe("counter logic: helpers are a subset of online buddies (unique people)", () => {
  it("3 helpers with many skills each: online 3, helpers 3 — never 8 vs 3", () => {
    const s = emptyState();
    const many = ["Programming", "Math", "English", "Physics", "Chemistry", "Biology", "History", "Music"];
    for (const id of ["u_1", "u_2", "u_3"]) {
      s.presence[id] = { id, code: `${id}-code`, country: null, skills: many, available: true, lastSeen: Date.now() };
    }
    const viewer = boardCounts(s, "u_viewer");
    // Per-skill rows are listings: they sum to 24. Dashboard stats are people.
    expect(viewer.skills.reduce((sum, r) => sum + r.online, 0)).toBe(24);
    expect(viewer.online).toBe(3);
    expect(viewer.helpersOnline).toBe(3);
    expect(viewer.helpersOnline).toBeLessThanOrEqual(viewer.online);
    // Self excluded from every counter.
    const asHelper = boardCounts(s, "u_1");
    expect(asHelper.online).toBe(2);
    expect(asHelper.helpersOnline).toBe(2);
  });

  it("mixed helper/seeker/session/listed-off: helpers and waiting stay subsets", () => {
    const s = emptyState();
    const now = Date.now();
    s.presence["u_helper"] = { id: "u_helper", code: "h", country: null, skills: ["Programming", "Math"], available: true, lastSeen: now };
    s.presence["u_off"] = { id: "u_off", code: "o", country: null, skills: ["Programming"], available: false, lastSeen: now };
    s.presence["u_seeker"] = { id: "u_seeker", code: "s", country: null, skills: [], available: false, lastSeen: now };
    s.presence["u_idle"] = { id: "u_idle", code: "i", country: null, skills: ["Math"], available: false, lastSeen: now };
    s.requests["r1"] = {
      id: "r1", userId: "u_seeker", code: "s", mode: "help-exchange", role: "seeker",
      topic: "Programming", topicNorm: "programming", lang: "both", scope: "worldwide",
      country: null, message: "", status: "open", createdAt: now,
      expiresAt: now + 60000, notified: [], notifiedCodes: [],
    } as never;
    const viewer = boardCounts(s, "u_viewer");
    expect(viewer.online).toBe(2); // helper + waiting seeker; listed-off/idle excluded
    expect(viewer.helpersOnline).toBe(1); // listed-off is not a helper online
    expect(viewer.waiting).toBe(1);
    expect(viewer.helpersOnline).toBeLessThanOrEqual(viewer.online);
    expect(viewer.waiting).toBeLessThanOrEqual(viewer.online);
  });
});
