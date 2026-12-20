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
