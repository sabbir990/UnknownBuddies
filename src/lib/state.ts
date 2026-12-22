import {
  FRIEND_DISCUSSION_WARNING_MS, type LangPref, type Scope,
} from "@shared/constants";

/** Ephemeral realtime state (presence, queue, sessions, inbox).
 *  Stored as one versioned JSON document behind a CAS store abstraction:
 *  Upstash Redis in production, in-memory for local dev / single instance.
 *  Chat messages live only here with a short TTL — there is deliberately
 *  no chat-history table in the durable database. */

export interface Presence {
  id: string;
  code: string;
  country: string | null;
  skills: string[];
  available: boolean;
  /** "matchable" = available helper, in queue, or in a session (counts as
   *  online on the board). "idle" = browsing the site: still site-present
   *  for friend online/invite, but never counted as a matchable buddy. */
  activity?: "idle" | "matchable";
  /** Open tab instance id -> last heartbeat. Closing one tab must not
   *  mark the identity offline while another tab is still open. */
  tabs?: Record<string, number>;
  lastSeen: number;
}

export type RequestStatus = "open" | "claimed" | "cancelled" | "expired";
export interface RequestRec {
  id: string;
  userId: string;
  code: string;
  mode: string;
  role: string;
  topic: string;
  topicNorm: string;
  lang: LangPref;
  scope: Scope;
  country: string | null;
  message: string;
  status: RequestStatus;
  createdAt: number;
  expiresAt: number;
  claimedBy?: string;
  sessionId?: string;
  /** Users who were notified about this request (for late-claim thank-you). */
  notified: string[];
  /** Anonymous codes of notified buddies, shown on the finding stage. */
  notifiedCodes?: string[];
}

export type FriendState = "none" | "a_requested" | "b_requested" | "friends" | "declined";
export interface SessionRec {
  id: string;
  a: string;
  b: string;
  aCode: string;
  bCode: string;
  mode: string;
  topic: string;
  lang: LangPref;
  scope: Scope;
  createdAt: number;
  endedAt?: number;
  endedBy?: string;
  /** Friend-invite chat ("Friend's Discussion"): fixed 30-minute lifetime.
   *  Normal matched sessions leave these unset and are unchanged. */
  friendChat?: boolean;
  /** Server-side close time for a Friend's Discussion; never extended. */
  expiresAt?: number;
  endReason?: "time_expired" | "ended";
  friendState: FriendState;
  /** Users who tapped "Not now" on the 2:00 add-friend prompt in THIS
   *  session. Per-user and server-side, so the prompt never reappears on
   *  the next poll/reload for them, while the buddy can still ask. */
  friendPromptDismissedBy?: string[];
  /** Active-chat clock for the 2:00 friend unlock; pauses on long silence. */
  activeBaseMs: number;
  activeSince: number;
  lastActivity: number;
  aTypingUntil: number;
  bTypingUntil: number;
  seenByA: number;
  seenByB: number;
  /** ONE shared video-room link for this chat (instant Jitsi room).
   *  First link wins; both buddies join this exact room. A legacy
   *  Google Meet link may be replaced once by an instant room. */
  meetLink?: string;
  meetBy?: string;
  meetAt?: number;
  /** Legacy in-flight Google room creation claim (dormant). */
  meetClaimId?: string;
  meetClaimAt?: number;
}

export type MsgKind = "text" | "gif" | "sticker" | "meet" | "system";
export interface Msg {
  id: string;
  sessionId: string;
  from: string;
  kind: MsgKind;
  text: string;
  at: number;
  reaction?: string; // legacy single reaction
  /** Per-buddy reactions: userId -> one emoji. Both buddies can react. */
  reactions?: Record<string, string>;
}

export interface EventRec {
  id: string;
  userId: string;
  type: string;
  data: Record<string, unknown>;
  at: number;
}

export interface AppState {
  version: number;
  presence: Record<string, Presence>;
  requests: Record<string, RequestRec>;
  sessions: Record<string, SessionRec>;
  messages: Record<string, Msg[]>;
  inbox: Record<string, EventRec[]>;
  rate: Record<string, number[]>;
}

export function emptyState(): AppState {
  return { version: 0, presence: {}, requests: {}, sessions: {}, messages: {}, inbox: {}, rate: {} };
}

// 90s, not 30s: Chrome intensively throttles timers in hidden/occluded
// windows to about one wake-up per minute, so a listed helper whose
// window sits behind others heartbeats ~60s apart and vanished from
// the Live Board under a 30s TTL while their window was still open.
// Normal tab close still drops presence instantly via pagehide; this
// grace only covers throttled heartbeats and abrupt crashes.
export const PRESENCE_TTL_MS = 90_000;
export const REQUEST_TTL_MS = 10 * 60_000;
export const SESSION_TTL_MS = 2 * 60 * 60_000;
export const INBOX_TTL_MS = 30 * 60_000;
export const MAX_MESSAGES_PER_SESSION = 200;
export const FRIEND_INVITE_TTL_MS = 10 * 60_000;

/** Recompute a buddy's presence activity from what they're actually doing:
 *  available helper, open queue request, or active session = matchable;
 *  anything else (idle browsing, just cancelled) = idle. */
export function refreshPresenceActivity(s: AppState, userId: string): void {
  const p = s.presence[userId];
  if (!p) return;
  const matchable = p.available
    || Object.values(s.requests).some((r) => r.userId === userId && r.status === "open")
    || Object.values(s.sessions).some((sess) => !sess.endedAt && (sess.a === userId || sess.b === userId));
  p.activity = matchable ? "matchable" : "idle";
}

/** Milliseconds left in a Friend's Discussion (null for normal sessions). */
export function discussionRemainingMs(sess: SessionRec, now = Date.now()): number | null {
  if (!sess.friendChat || !sess.expiresAt) return null;
  return Math.max(0, sess.expiresAt - now);
}

/** True during the final 5 minutes of a Friend's Discussion. */
export function isDiscussionWarning(sess: SessionRec, now = Date.now()): boolean {
  const remaining = discussionRemainingMs(sess, now);
  return remaining !== null && !sess.endedAt && remaining > 0 &&
    remaining <= FRIEND_DISCUSSION_WARNING_MS;
}

/** Close every Friend's Discussion whose 30 minutes are done: mark ended
 *  (tombstone kept so both clients learn via sync) and purge its messages
 *  so the free store stays light. Returns the sessions just expired.
 *  A report filed earlier keeps only its moderation snapshot in the DB. */
export function expireFriendDiscussions(s: AppState, now = Date.now()): SessionRec[] {
  const expired: SessionRec[] = [];
  for (const sess of Object.values(s.sessions)) {
    if (!sess.friendChat || !sess.expiresAt || sess.endedAt) continue;
    if (now < sess.expiresAt) continue;
    sess.endedAt = sess.expiresAt;
    sess.endReason = "time_expired";
    delete s.messages[sess.id];
    refreshPresenceActivity(s, sess.a);
    refreshPresenceActivity(s, sess.b);
    expired.push(sess);
  }
  return expired;
}

/** Drop expired records so the state document stays small. */
export function pruneState(s: AppState, now = Date.now()): void {
  expireFriendDiscussions(s, now);
  for (const [id, p] of Object.entries(s.presence)) {
    if (p.tabs) {
      for (const [tabId, seen] of Object.entries(p.tabs)) {
        if (now - seen > PRESENCE_TTL_MS) delete p.tabs[tabId];
      }
      const tabSeen = Object.values(p.tabs);
      if (tabSeen.length) p.lastSeen = Math.max(p.lastSeen, ...tabSeen);
      else delete p.tabs;
    }
    if (now - p.lastSeen > PRESENCE_TTL_MS) delete s.presence[id];
  }
  for (const [id, r] of Object.entries(s.requests)) {
    if (r.status === "open" && now > r.expiresAt) r.status = "expired";
    if (now - r.createdAt > SESSION_TTL_MS) delete s.requests[id];
  }
  for (const [id, sess] of Object.entries(s.sessions)) {
    if (now - sess.lastActivity > SESSION_TTL_MS) {
      delete s.sessions[id];
      delete s.messages[id];
    }
  }
  for (const [userId, events] of Object.entries(s.inbox)) {
    const kept = events.filter((e) => now - e.at < INBOX_TTL_MS).slice(-100);
    if (kept.length) s.inbox[userId] = kept;
    else delete s.inbox[userId];
  }
  for (const [key, stamps] of Object.entries(s.rate)) {
    const kept = stamps.filter((t) => now - t < 60_000);
    if (kept.length) s.rate[key] = kept;
    else delete s.rate[key];
  }
}

export function pushEvent(
  s: AppState, userId: string, type: string,
  data: Record<string, unknown>, notify: Set<string>,
): void {
  const ev: EventRec = {
    id: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
    userId, type, data, at: Date.now(),
  };
  (s.inbox[userId] ||= []).push(ev);
  notify.add(userId);
}

/** Sliding-window rate limit inside the state doc. Returns true if allowed. */
export function rateLimit(s: AppState, key: string, limit: number, windowMs = 60_000): boolean {
  const now = Date.now();
  const stamps = (s.rate[key] ||= []).filter((t) => now - t < windowMs);
  if (stamps.length >= limit) { s.rate[key] = stamps; return false; }
  stamps.push(now);
  s.rate[key] = stamps;
  return true;
}

/** Record a heartbeat from one tab instance of an identity. */
export function touchPresenceTab(p: Presence, tabId: string | null, now = Date.now()): void {
  p.lastSeen = now;
  if (!tabId) return;
  (p.tabs ||= {})[tabId] = now;
  // Bound the map: a reopened tab gets a fresh id, old ones expire.
  const entries = Object.entries(p.tabs).sort((a, b) => b[1] - a[1]).slice(0, 8);
  p.tabs = Object.fromEntries(entries);
}

/** One tab closed. Returns true only when no fresh tab remains, i.e. the
 *  identity really went offline. Legacy clients send no tab id: they keep
 *  the old whole-presence removal. */
export function removePresenceTab(
  s: AppState, userId: string, tabId: string | null, now = Date.now(),
): boolean {
  const p = s.presence[userId];
  if (!p) return true;
  if (!tabId || !p.tabs || !(tabId in p.tabs)) {
    if (tabId && p.tabs && Object.values(p.tabs).some((seen) => now - seen <= PRESENCE_TTL_MS)) {
      return false; // another tab is still open
    }
    delete s.presence[userId];
    return true;
  }
  delete p.tabs[tabId];
  const fresh = Object.values(p.tabs).filter((seen) => now - seen <= PRESENCE_TTL_MS);
  if (fresh.length) {
    p.lastSeen = Math.max(...fresh);
    return false;
  }
  delete s.presence[userId];
  return true;
}

/** Queue a Friend's Discussion invite. Always queued (with expiry) even
 *  when the friend's presence is momentarily stale/missing — an invite
 *  must never silently vanish because a tab was just reopened. A repeat
 *  invite from the same buddy replaces the pending one. */
export function queueFriendInvite(
  s: AppState, from: { id: string; code: string }, toId: string,
  topic: string, notify: Set<string>, now = Date.now(),
): { online: boolean; queued: true; expiresAt: number } {
  const expiresAt = now + FRIEND_INVITE_TTL_MS;
  if (s.inbox[toId]) {
    s.inbox[toId] = s.inbox[toId].filter(
      (e) => !(e.type === "friend_invite" && e.data.fromId === from.id),
    );
  }
  pushEvent(s, toId, "friend_invite", {
    fromId: from.id, fromCode: from.code, topic, expiresAt,
  }, notify);
  const p = s.presence[toId];
  return { online: Boolean(p && now - p.lastSeen <= PRESENCE_TTL_MS), queued: true, expiresAt };
}

export function isExpiredFriendInvite(ev: EventRec, now = Date.now()): boolean {
  return ev.type === "friend_invite" &&
    typeof ev.data.expiresAt === "number" && now > ev.data.expiresAt;
}

/** Atomically consume a pending Friend's Discussion invite from `fromId`
 *  to `toId`. Returns the invite only if it exists and is unexpired;
 *  expired invites are removed and never accepted. Wrong-direction or
 *  missing invites return null. Call inside the state mutation so two
 *  accepts cannot both consume the same invite. */
export function consumeFriendInvite(
  s: AppState, fromId: string, toId: string, now = Date.now(),
): EventRec | null {
  const inbox = s.inbox[toId];
  if (!inbox) return null;
  const idx = inbox.findIndex(
    (e) => e.type === "friend_invite" && e.data.fromId === fromId,
  );
  if (idx === -1) return null;
  const [ev] = inbox.splice(idx, 1);
  if (!inbox.length) delete s.inbox[toId];
  if (isExpiredFriendInvite(ev, now)) return null;
  return ev;
}

/** The pair's currently active Friend's Discussion, if any. Used so a
 *  double-accept returns the existing discussion instead of creating a
 *  duplicate session. */
export function activeFriendDiscussion(
  s: AppState, x: string, y: string, now = Date.now(),
): SessionRec | null {
  const active = Object.values(s.sessions).filter((sess) =>
    sess.friendChat && !sess.endedAt &&
    (!sess.expiresAt || sess.expiresAt > now) &&
    ((sess.a === x && sess.b === y) || (sess.a === y && sess.b === x)));
  active.sort((m, n) => n.createdAt - m.createdAt);
  return active[0] || null;
}

/** Claim the session's single shared video-room link. Returns the
 *  winning link and whether this call created it. Call inside mutate()
 *  so CAS makes concurrent claims race-safe: the loser retries, sees
 *  meetLink set, and reuses the winner. `force` replaces a legacy
 *  Google Meet link with an instant room exactly once. */
export function claimMeetLink(
  sess: SessionRec, userId: string, link: string, force = false, now = Date.now(),
): { link: string; created: boolean } {
  if (sess.meetLink && !force) return { link: sess.meetLink, created: false };
  sess.meetLink = link;
  sess.meetBy = userId;
  sess.meetAt = now;
  return { link, created: true };
}
