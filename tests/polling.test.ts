import { describe, expect, it } from "vitest";
import {
  LEGACY_CALLS_PER_10_MIN, PRESENCE_GRACE_MS, PRESENCE_HEARTBEAT_MS,
  callsPer10Minutes, deriveSyncActivity, heartbeatIntervalMs,
  jitteredIntervalMs, syncIntervalMs,
} from "@/lib/polling";

describe("adaptive sync intervals", () => {
  it("keeps chat live and idle browsing slow without Pusher", () => {
    expect(syncIntervalMs("chat", false)).toBe(2_500);
    expect(syncIntervalMs("queue", false)).toBe(3_000);
    expect(syncIntervalMs("claim", false)).toBe(5_000);
    expect(syncIntervalMs("helper", false)).toBe(5_000);
    expect(syncIntervalMs("home", false)).toBe(15_000);
    expect(syncIntervalMs("wall", false)).toBe(20_000);
    expect(syncIntervalMs("ended", false)).toBe(20_000);
  });

  it("relaxes to a safety net when Pusher is connected", () => {
    expect(syncIntervalMs("chat", true)).toBe(15_000);
    expect(syncIntervalMs("queue", true)).toBe(15_000);
    expect(syncIntervalMs("helper", true)).toBe(15_000);
    expect(syncIntervalMs("home", true)).toBe(30_000);
    // Disconnect = back to fast polling, no state to reset.
    expect(syncIntervalMs("chat", false)).toBeLessThan(syncIntervalMs("chat", true));
  });

  it("derives activity with the most time-critical state winning", () => {
    expect(deriveSyncActivity({ screen: "chat", hasClaimNotice: true })).toBe("chat");
    expect(deriveSyncActivity({ screen: "chat", sessionEnded: true })).toBe("home");
    expect(deriveSyncActivity({ screen: "matching", available: true, skillCount: 2 })).toBe("queue");
    expect(deriveSyncActivity({ screen: "home", hasClaimNotice: true })).toBe("claim");
    expect(deriveSyncActivity({ screen: "home", available: true, skillCount: 1 })).toBe("helper");
    // Listed but Available off is idle: no claim can arrive.
    expect(deriveSyncActivity({ screen: "home", available: false, skillCount: 3 })).toBe("home");
    expect(deriveSyncActivity({ screen: "home", available: true, skillCount: 0 })).toBe("home");
    expect(deriveSyncActivity({ screen: "wall" })).toBe("wall");
    expect(deriveSyncActivity({ screen: "ended" })).toBe("ended");
    expect(deriveSyncActivity({ screen: "chat", hidden: true })).toBe("hidden");
  });

  it("jitters within ±20% so clients do not poll in lockstep", () => {
    expect(jitteredIntervalMs(10_000, () => 0)).toBe(8_000);
    expect(jitteredIntervalMs(10_000, () => 1)).toBe(12_000);
    expect(jitteredIntervalMs(10_000, () => 0.5)).toBe(10_000);
    expect(jitteredIntervalMs(2_500, () => 1)).toBe(3_000);
  });

  it("heartbeat stays far under the 90s presence grace", () => {
    expect(PRESENCE_HEARTBEAT_MS).toBe(25_000);
    expect(heartbeatIntervalMs(() => 0)).toBe(22_500);
    expect(heartbeatIntervalMs(() => 1)).toBe(27_500);
    // Two fully missed beats still cannot expire presence.
    expect(heartbeatIntervalMs(() => 1) * 3).toBeLessThan(PRESENCE_GRACE_MS);
  });

  it("cuts function calls per 10-minute visit vs the legacy baseline", () => {
    expect(LEGACY_CALLS_PER_10_MIN.total).toBe(290);
    expect(callsPer10Minutes("home", false)).toEqual({ syncs: 40, heartbeats: 24, total: 64 });
    expect(callsPer10Minutes("helper", false).total).toBe(144);
    expect(callsPer10Minutes("queue", false).total).toBe(224);
    expect(callsPer10Minutes("chat", false).total).toBe(264);
    expect(callsPer10Minutes("chat", true).total).toBe(64);
    expect(callsPer10Minutes("home", true).total).toBe(44);
    expect(callsPer10Minutes("hidden", false).syncs).toBe(0);
  });
});
