/**
 * Adaptive sync scheduling (free-tier capacity).
 *
 * Polling every 2.5s everywhere cost ~290 function calls per 10-minute
 * visit (240 syncs + 50 presence heartbeats) and saturated the free
 * Redis/Vercel tiers at roughly 100-200 concurrent users. The interval
 * now follows what the user is actually doing:
 *
 * - chat: messages/typing/seen need to feel live -> 2.5s
 * - queue: a match/claim should land promptly -> 3s
 * - claim: a helper with a claim notice on screen -> 5s
 * - helper: Available with listed skills, awaiting a claim -> 5s
 * - home: idle browsing; counts/invites can lag a little -> 15s
 * - wall / ended: nothing time-critical -> 20s
 * - hidden: no sync at all (visibilitychange syncs on return)
 *
 * When Pusher is connected, realtime nudges trigger an immediate sync,
 * so polling becomes a safety net only: 15s in chat/queue/helper,
 * 30s idle. If Pusher disconnects or errors, the client flips back to
 * the fast intervals above automatically.
 *
 * Presence heartbeat is 25s (was 12s): the server presence grace is
 * 90s, so even two missed beats (or Chrome's ~60s background timer
 * throttling) keep a buddy listed, while heartbeat state-writes halve.
 */

export type SyncActivity =
  | "chat" | "queue" | "claim" | "helper" | "home" | "wall" | "ended" | "hidden";

export const PRESENCE_HEARTBEAT_MS = 25_000;
/** Server presence grace (state.ts PRESENCE_TTL_MS); heartbeat must stay well under it. */
export const PRESENCE_GRACE_MS = 90_000;

const INTERVALS: Record<SyncActivity, { polling: number; pusher: number }> = {
  chat: { polling: 2_500, pusher: 15_000 },
  queue: { polling: 3_000, pusher: 15_000 },
  claim: { polling: 5_000, pusher: 15_000 },
  helper: { polling: 5_000, pusher: 15_000 },
  home: { polling: 15_000, pusher: 30_000 },
  wall: { polling: 20_000, pusher: 30_000 },
  ended: { polling: 20_000, pusher: 30_000 },
  // Hidden tabs never sync; this is only how often the scheduler
  // re-checks visibility if the visibilitychange event was missed.
  hidden: { polling: 15_000, pusher: 15_000 },
};

export function syncIntervalMs(activity: SyncActivity, pusherConnected: boolean): number {
  const row = INTERVALS[activity];
  return pusherConnected ? row.pusher : row.polling;
}

export interface ActivityInput {
  screen: string;
  sessionEnded?: boolean;
  hasClaimNotice?: boolean;
  available?: boolean;
  skillCount?: number;
  hidden?: boolean;
}

/** Most time-critical activity wins: chat > queue > claim > helper > idle. */
export function deriveSyncActivity(input: ActivityInput): SyncActivity {
  if (input.hidden) return "hidden";
  if (input.screen === "chat" && !input.sessionEnded) return "chat";
  if (input.screen === "matching") return "queue";
  if (input.hasClaimNotice) return "claim";
  if (input.available && (input.skillCount ?? 0) > 0) return "helper";
  if (input.screen === "wall") return "wall";
  if (input.screen === "ended") return "ended";
  return "home";
}

/**
 * ±20% jitter so thousands of clients that loaded together do not
 * poll in lockstep (thundering herd). `rand` is injectable for tests.
 */
export function jitteredIntervalMs(
  baseMs: number, rand: () => number = Math.random, fraction = 0.2,
): number {
  const spread = baseMs * fraction;
  return Math.max(500, Math.round(baseMs - spread + rand() * spread * 2));
}

export function heartbeatIntervalMs(rand: () => number = Math.random): number {
  // ±10%: 22.5-27.5s, always far under the 90s presence grace.
  return jitteredIntervalMs(PRESENCE_HEARTBEAT_MS, rand, 0.1);
}

/** Function calls (syncs + heartbeats) for a 10-minute visit in one state. */
export function callsPer10Minutes(
  activity: SyncActivity, pusherConnected: boolean,
): { syncs: number; heartbeats: number; total: number } {
  const syncs = activity === "hidden"
    ? 0
    : Math.round(600_000 / syncIntervalMs(activity, pusherConnected));
  const heartbeats = Math.round(600_000 / PRESENCE_HEARTBEAT_MS);
  return { syncs, heartbeats, total: syncs + heartbeats };
}

/** Pre-upgrade baseline: 2.5s sync + 12s heartbeat everywhere. */
export const LEGACY_CALLS_PER_10_MIN = { syncs: 240, heartbeats: 50, total: 290 };
