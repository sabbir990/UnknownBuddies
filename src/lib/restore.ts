export type RestoreScreen = "home" | "matching" | "chat" | "ended" | "wall";

export interface RestoreInput {
  /** First sync after page load: inbox events are replays, not live news. */
  firstSync: boolean;
  current: RestoreScreen;
  /** Session truth from the server (newest active, else latest ended). */
  session: { id: string; ended: boolean } | null;
  /** Session id of an unseen `matched` event in this payload, if any. */
  newMatchedId: string | null;
  /** Session ids of unseen `chat_ended` events in this payload. */
  newEndedIds: string[];
  /** Ended session the user already dismissed (persisted across reloads). */
  dismissedEndedId: string | null;
  /** Session id the client was polling, if any. */
  knownSessionId: string | null;
  /** The viewer has an open (queued) matching request right now. */
  hasOpenRequest?: boolean;
}

/**
 * Decide the screen after a sync, or null to keep the current screen.
 *
 * The server session record is the truth; inbox events are only hints.
 * On reload the inbox replays old `matched`/`chat_ended` events, so a
 * replayed match must never reopen a chat whose session already ended
 * or was purged — that left users on a blank chat screen with no exit,
 * on every refresh.
 */
export function decideRestoreScreen(input: RestoreInput): RestoreScreen | null {
  const { firstSync, current, session, newMatchedId, newEndedIds, dismissedEndedId, knownSessionId, hasOpenRequest } = input;
  const inFlow = current === "chat" || current === "matching" || current === "ended";

  if (session && !session.ended) {
    // Genuinely active: restore it on load, on a fresh match, or whenever
    // we are already in the chat flow (e.g. ended screen -> new discussion).
    if (firstSync || newMatchedId === session.id || inFlow) return "chat";
    return null; // user deliberately went home mid-chat; don't yank them back
  }

  // Re-search after exiting a chat: a fresh request is queued while sync
  // still reports the previous (ended) session. The queue screen must
  // win — otherwise the matching screen is yanked to home/ended within
  // one poll while the request stays invisibly open, and the next
  // complementary buddy drops both users into a chat "all of a sudden"
  // with no queue ever shown. A genuinely new match still wins below.
  if (hasOpenRequest && (!newMatchedId || newMatchedId === session?.id)) {
    if (firstSync || current === "matching" || current === "ended") return "matching";
    return null; // deliberately browsing home/wall while queued; don't yank
  }

  if (session && session.ended) {
    if (dismissedEndedId === session.id) {
      return inFlow ? "home" : null;
    }
    if (firstSync || inFlow || newEndedIds.includes(session.id)) return "ended";
    return null;
  }

  // No session record at all.
  if (newMatchedId) {
    if (firstSync) {
      // Replayed match for a purged session: it ended, show that once.
      return dismissedEndedId === newMatchedId ? "home" : "ended";
    }
    // Live match whose session record is not in this payload yet:
    // enter chat (recovery state renders) and refetch.
    return "chat";
  }
  if (current === "chat" && knownSessionId) return "ended"; // purged mid-chat
  return null;
}
