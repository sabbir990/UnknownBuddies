import {
  FRIEND_DISCUSSION_MS, FRIEND_DISCUSSION_TOPIC, FRIEND_UNLOCK_SECONDS,
  MAX_MESSAGE_LENGTH, canUsePrivate, complementaryRole,
  isAgeBand, isModeId, isPrivateMode, modeById, normalizeTopic, scopesCompatible,
  type AgeBand, type LangPref, type Scope,
} from "@shared/constants";
import { BANGLA_GIFS, STICKERS } from "@shared/content";
import { containsSevereAbuse, filterPersonalInfo } from "@shared/filter";
import { boardCounts, matchingBuddies, notifyHint, requestView } from "./board";
import { getDb } from "./db";
import { sendFeedbackEmail, validateFeedback } from "./feedback";
import {
  MeetNotConfiguredError, createGoogleMeetRoom,
  handleGoogleMeetCallback, handleGoogleMeetStart,
} from "./google-meet";
import {
  detectCountry, error, hashToken, json, newBuddyCode, newId,
  readJson, requireAuth, str, type AuthedUser,
} from "./http";
import { evaluateClaim, findMatch, type MatchCandidate } from "./matching";
import { authorizeChannel, notifyUsers, pusherConfigured } from "./pusher";
import { isSingleEmoji, toggleReaction } from "./reactions";
import {
  INBOX_TTL_MS, MAX_MESSAGES_PER_SESSION, PRESENCE_TTL_MS, REQUEST_TTL_MS, discussionRemainingMs, pruneState,
  activeFriendDiscussion, consumeFriendInvite, expireFriendDiscussions,
  isDiscussionWarning, isExpiredFriendInvite,
  claimMeetLink, pushEvent, queueFriendInvite, rateLimit, refreshPresenceActivity,
  removePresenceTab, touchPresenceTab,
  type AppState, type Msg, type RequestRec, type SessionRec,
} from "./state";
import { getStore, mutate, readState } from "./store";

// ------------------------------------------------------------ helpers
function sessionActiveMs(sess: SessionRec, now = Date.now()): number {
  if (sess.endedAt) return sess.activeBaseMs;
  return sess.activeBaseMs + Math.max(0, now - sess.activeSince);
}

/** Pause the friend-unlock clock during long silences (>2 min gap). */
function touchSession(sess: SessionRec, now = Date.now()): void {
  if (now - sess.lastActivity > 120_000 && !sess.endedAt) {
    sess.activeBaseMs += Math.max(0, sess.lastActivity - sess.activeSince);
    sess.activeSince = now;
  }
  sess.lastActivity = now;
}

function sessionView(sess: SessionRec, me: string, state?: AppState) {
  const iAmA = sess.a === me;
  const now = Date.now();
  return {
    id: sess.id,
    mode: sess.mode,
    topic: sess.topic,
    lang: sess.lang,
    scope: sess.scope,
    peerId: iAmA ? sess.b : sess.a,
    peerCode: iAmA ? sess.bCode : sess.aCode,
    createdAt: sess.createdAt,
    ended: Boolean(sess.endedAt),
    endedByMe: sess.endedBy === me,
    endReason: sess.endReason ?? null,
    // Friend's Discussion: fixed 30-minute lifetime, 5-minute warning.
    friendChat: Boolean(sess.friendChat),
    expiresAt: sess.expiresAt ?? null,
    remainingMs: discussionRemainingMs(sess, now),
    warning: isDiscussionWarning(sess, now),
    activeMs: sessionActiveMs(sess, now),
    friendUnlockSeconds: FRIEND_UNLOCK_SECONDS,
    friendState:
      sess.friendState === "friends" ? "friends"
      : sess.friendState === "declined" ? "declined"
      : sess.friendState === "a_requested" ? (iAmA ? "sent" : "incoming")
      : sess.friendState === "b_requested" ? (iAmA ? "incoming" : "sent")
      : sess.friendPromptDismissedBy?.includes(me) ? "dismissed"
      : "none",
    peerTyping: (iAmA ? sess.bTypingUntil : sess.aTypingUntil) > now,
    // Live peer presence: site presence (idle counts) within the TTL.
    // Typing also proves the peer is here even if a heartbeat was missed.
    peerOnline: Boolean(
      ((iAmA ? sess.bTypingUntil : sess.aTypingUntil) > now) ||
      (state?.presence[iAmA ? sess.b : sess.a] &&
        now - state.presence[iAmA ? sess.b : sess.a].lastSeen <= PRESENCE_TTL_MS),
    ),
    peerSeenAt: iAmA ? sess.seenByB : sess.seenByA,
    meetLink: sess.meetLink ?? null,
  };
}

function createSession(
  state: AppState, notify: Set<string>,
  x: { id: string; code: string }, y: { id: string; code: string },
  mode: string, topic: string, lang: LangPref, scope: Scope,
  friendChat = false,
): SessionRec {
  const now = Date.now();
  const sess: SessionRec = {
    id: newId("sess_"), a: x.id, b: y.id, aCode: x.code, bCode: y.code,
    mode, topic, lang, scope, createdAt: now,
    friendChat: friendChat || undefined,
    expiresAt: friendChat ? now + FRIEND_DISCUSSION_MS : undefined,
    friendState: friendChat ? "friends" : "none",
    activeBaseMs: friendChat ? FRIEND_UNLOCK_SECONDS * 1000 : 0,
    activeSince: now, lastActivity: now,
    aTypingUntil: 0, bTypingUntil: 0, seenByA: 0, seenByB: 0,
  };
  state.sessions[sess.id] = sess;
  state.messages[sess.id] = [];
  for (const [user, peer] of [[x, y], [y, x]] as const) {
    pushEvent(state, user.id, "matched", {
      sessionId: sess.id, mode, topic, peerCode: peer.code, peerId: peer.id,
      friendChat: Boolean(sess.friendChat), expiresAt: sess.expiresAt ?? null,
    }, notify);
  }
  return sess;
}

function endSession(state: AppState, notify: Set<string>, sess: SessionRec, by: string): void {
  if (sess.endedAt) return;
  sess.activeBaseMs = sessionActiveMs(sess);
  sess.endedAt = Date.now();
  sess.endedBy = by;
  sess.endReason = "ended";
  const peer = sess.a === by ? sess.b : sess.a;
  pushEvent(state, peer, "chat_ended", { sessionId: sess.id }, notify);
}

function langOf(v: unknown): LangPref {
  return v === "bn" || v === "en" ? v : "both";
}
function scopeOf(v: unknown): Scope {
  return v === "bd-only" ? "bd-only" : "worldwide";
}

/** Private 1-to-1 features are 18+; 14–17 get public surfaces only. */
function adultOnly(me: AuthedUser): Response | null {
  if (canUsePrivate(me.ageBand)) return null;
  return json({
    error: "Private 1-to-1 chat is 18+. The Kindness Wall is public and open from 14+.",
    code: "AGE_18_REQUIRED",
  }, 403);
}

/** Viewer's friend ids for Live Board friend flags (adults only). */
async function friendIdSet(me: AuthedUser): Promise<Set<string>> {
  if (!canUsePrivate(me.ageBand)) return new Set();
  const friends = await getDb().listFriends(me.id);
  return new Set(friends.map((f) => f.friendId));
}

// ------------------------------------------------------------ handlers
async function handleIdentity(req: Request): Promise<Response> {
  const body = await readJson(req);
  // Minimum age is 14+. Back-compat: the old client sent ageConfirmed for 18+.
  const ageBand: AgeBand | null = isAgeBand(body.ageBand)
    ? body.ageBand
    : body.ageConfirmed === true ? "18+" : null;
  if (!ageBand || (body.rulesConfirmed !== true && body.ageConfirmed !== true)) {
    return error("Confirm your age (14–17 or 18+) and the kindness rules to continue.", 403);
  }
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0] || "local";
  const notify = new Set<string>();
  const allowed = await mutate((s) => rateLimit(s, `identity:${ip}`, 20));
  void notify;
  if (!allowed.result) return error("Too many identities created. Try again later.", 429);
  const id = newId("u_");
  const secret = newId();
  const token = `${id}.${secret}`;
  const code = newBuddyCode();
  await getDb().createIdentity({ id, code, tokenHash: hashToken(token), createdAt: Date.now(), ageBand });
  return json({ id, token, code, ageBand });
}

async function handleSync(req: Request, me: AuthedUser): Promise<Response> {
  const url = new URL(req.url);
  const sessionId = url.searchParams.get("sessionId") || "";
  const sinceMsg = Number(url.searchParams.get("sinceMsg") || 0);
  // Persist Friend's Discussion expiry (close + purge messages) the first
  // time any poll observes it, and tell both buddies so both chats close
  // within one poll. Raw load first: readState prunes only its copy.
  const raw = await getStore().load();
  const now = Date.now();
  const due = Object.values(raw.sessions).some(
    (sess) => sess.friendChat && sess.expiresAt && !sess.endedAt && now >= sess.expiresAt,
  );
  if (due) {
    const notify = new Set<string>();
    await mutate((s) => {
      for (const sess of expireFriendDiscussions(s)) {
        for (const uid of [sess.a, sess.b]) {
          pushEvent(s, uid, "chat_ended", {
            sessionId: sess.id, endReason: "time_expired", topic: sess.topic,
          }, notify);
        }
      }
    });
    await notifyUsers(notify);
  }
  // One state load and ONE Neon query (friends + blocked together):
  // sync is the hottest endpoint, so each saved round trip is felt
  // directly as button responsiveness and free-tier headroom.
  // 14-17 have no friends/blocks/private requests: skip the query.
  const state = due ? await readState() : raw;
  if (!due) pruneState(state, now);
  const { friends, blocked } = canUsePrivate(me.ageBand)
    ? await getDb().listFriendsAndBlocked(me.id)
    : { friends: [], blocked: new Set<string>() };
  const board = boardCounts(state, me.id,
    new Set(friends.map((f) => f.friendId)));
  // 14–17 never receive private-contact alerts (claim requests, friend invites).
  // Expired queued invites never pop up late.
  const events = (state.inbox[me.id] || []).filter(
    (ev) => !isExpiredFriendInvite(ev, now) &&
      (canUsePrivate(me.ageBand) ||
        (ev.type !== "request_notification" && ev.type !== "friend_invite")),
  );
  const requested = sessionId ? state.sessions[sessionId] : undefined;
  const requestedMine = requested && (requested.a === me.id || requested.b === me.id)
    ? requested : undefined;
  // A newly accepted Friend's Discussion (or fresh match) must win over the
  // previous ended session the client may still be polling: otherwise the
  // inviter lands on "this chat has ended" instead of the new chat.
  const newestActive = Object.values(state.sessions)
    .filter((x) => (x.a === me.id || x.b === me.id) && !x.endedAt)
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  // On reload the client polls with no session id. If nothing is active,
  // still report the most recently ended session (within the inbox TTL)
  // so the client can show the ended screen instead of replaying an old
  // `matched` event into a blank chat with no exit.
  const newestEnded = Object.values(state.sessions)
    .filter((x) => (x.a === me.id || x.b === me.id) && x.endedAt &&
      now - x.endedAt < INBOX_TTL_MS)
    .sort((a, b) => (b.endedAt || 0) - (a.endedAt || 0))[0];
  const myRequest = Object.values(state.requests)
    .filter((r) => r.userId === me.id && r.status === "open")
    .sort((a, b) => b.createdAt - a.createdAt)[0];
  // Queued again after exiting a chat: the old ended session must not be
  // reported alongside the fresh open request, or the client adopts the
  // dead session id and yanks the queue screen to home/ended while the
  // request stays invisibly open (sudden chat when a buddy matches).
  const sess = newestActive && (!requestedMine || requestedMine.endedAt || newestActive.createdAt > requestedMine.createdAt)
    ? newestActive
    : myRequest ? undefined
    : (requestedMine || newestEnded);
  const messages = sess
    ? (state.messages[sess.id] || []).filter((m) => m.at > sinceMsg || sinceMsg === 0)
    : [];
  return json({
    ageBand: me.ageBand,
    serverTime: Date.now(),
    transport: pusherConfigured() ? "pusher+polling" : "polling",
    online: board.online, helpersOnline: board.helpersOnline, waiting: board.waiting,
    board: board.skills,
    modeWaiting: board.modeWaiting,
    queueCounts: board.queueCounts,
    events,
    session: sess ? sessionView(sess, me.id, state) : null,
    messages,
    myRequest: myRequest ? requestView(state, myRequest, blocked) : null,
    // State-derived claim notices: open requests that notified me. The
    // modal must survive reload/background/missed polls, not depend on
    // catching one inbox event exactly once.
    pendingNotices: canUsePrivate(me.ageBand)
      ? Object.values(state.requests)
          .filter((r) => r.status === "open" && r.userId !== me.id &&
            r.notified.includes(me.id) && !blocked.has(r.userId))
          .map((r) => ({
            requestId: r.id, mode: r.mode, topic: r.topic, message: r.message,
            fromCode: r.code, neededRole: complementaryRole(r.mode, r.role),
            expiresAt: r.expiresAt,
          }))
      : [],
    friendsOnline: canUsePrivate(me.ageBand)
      ? friends.filter((f) => state.presence[f.friendId]).map((f) => f.friendId)
      : [],
  });
}

async function handlePresence(req: Request, me: AuthedUser): Promise<Response> {
  const body = await readJson(req);
  const skills = Array.isArray(body.skills)
    ? body.skills.filter((s): s is string => typeof s === "string").map((s) => s.trim().slice(0, 60)).filter(Boolean).slice(0, 30)
    : [];
  // Skill listing / availability leads to private contact: 18+ only.
  // A 14–17 presence is counted online but never listed or notified.
  const adult = canUsePrivate(me.ageBand);
  const skillsFinal = adult ? skills : [];
  const available = adult && body.available === true;
  const country = detectCountry(req);
  const tabId = str(body.tabId, 80) || null;
  // One Neon query for blocked + board friend flags (heartbeat is hot).
  const social = adult
    ? await getDb().listFriendsAndBlocked(me.id)
    : { friends: [], blocked: new Set<string>() };
  const blocked = social.blocked;
  const notify = new Set<string>();
  const now0 = Date.now();
  await mutate((s) => {
    const prev = s.presence[me.id];
    // Unchanged heartbeat within a few seconds: skip the write entirely
    // (mutate() detects the no-op). Presence TTL is 90s, heartbeat 25s,
    // so refreshing lastSeen every beat only added write contention.
    if (prev && now0 - prev.lastSeen < 6000 && prev.available === available &&
        prev.country === country &&
        JSON.stringify(prev.skills) === JSON.stringify(skillsFinal) &&
        (!tabId || (prev.tabs && tabId in prev.tabs))) {
      return;
    }
    const prevTabs = prev?.tabs;
    s.presence[me.id] = {
      id: me.id, code: me.code, country, skills: skillsFinal, available,
      tabs: prevTabs, lastSeen: Date.now(),
    };
    touchPresenceTab(s.presence[me.id], tabId);
    // Heartbeat alone never makes an idle browser "online": matchable only
    // when available, in an open queue, or in an active session.
    refreshPresenceActivity(s, me.id);
    // A matching buddy coming online gets notified about open requests,
    // so a waiting seeker is not stranded with "0 online".
    if (available) {
      for (const r of Object.values(s.requests)) {
        if (r.status !== "open" || r.userId === me.id || blocked.has(r.userId)) continue;
        const m = modeById(r.mode);
        if (!m || r.role !== m.roles[0].id) continue;
        if (!skillsFinal.some((sk) => normalizeTopic(sk) === r.topicNorm)) continue;
        if (!scopesCompatible(r.scope, r.country, "worldwide", country)) continue;
        if (r.notified.includes(me.id)) continue;
        r.notified.push(me.id);
        (r.notifiedCodes ||= []).push(me.code);
        pushEvent(s, me.id, "request_notification", {
          requestId: r.id, mode: r.mode, topic: r.topic, message: r.message,
          fromCode: r.code, neededRole: complementaryRole(r.mode, r.role),
          expiresAt: r.expiresAt,
        }, notify);
      }
    }
  });
  await notifyUsers(notify);
  const state = await readState();
  const board = boardCounts(state, me.id,
    new Set(social.friends.map((f) => f.friendId)));
  return json({ online: board.online, helpersOnline: board.helpersOnline, waiting: board.waiting, board: board.skills, modeWaiting: board.modeWaiting, queueCounts: board.queueCounts, country, ageBand: me.ageBand });
}

async function handleCreateRequest(req: Request, me: AuthedUser): Promise<Response> {
  const gate = adultOnly(me); if (gate) return gate;
  const body = await readJson(req);
  const mode = str(body.mode, 40);
  const role = str(body.role, 40);
  const topic = str(body.topic, 80).trim();
  if (!isModeId(mode)) return error("Unknown mode.");
  if (!isPrivateMode(mode)) return error("Kindness Wall has no matching — post on the wall instead.");
  if (!complementaryRole(mode, role)) return error("Unknown role for this mode.");
  if (!topic) return error("Choose a topic or skill.");
  const lang = langOf(body.lang);
  const scope = scopeOf(body.scope);
  const country = detectCountry(req);
  const message = filterPersonalInfo(str(body.message, 280)).text;
  const blocked = await getDb().blockedPairIds(me.id);
  const notify = new Set<string>();

  const { result } = await mutate((s) => {
    if (!rateLimit(s, `request:${me.id}`, 15)) return { error: "rate" as const };
    // One open request per user: replace any previous.
    for (const r of Object.values(s.requests)) {
      if (r.userId === me.id && r.status === "open") r.status = "cancelled";
    }
    s.presence[me.id] = {
      ...(s.presence[me.id] || { skills: [], available: false }),
      id: me.id, code: me.code, country, activity: "matchable", lastSeen: Date.now(),
    };
    const incoming: MatchCandidate = {
      userId: me.id, mode, role, topicNorm: normalizeTopic(topic), lang, scope, country,
    };
    const match = findMatch(incoming, Object.values(s.requests), blocked);
    if (match) {
      match.status = "claimed";
      match.claimedBy = me.id;
      const sess = createSession(
        s, notify,
        { id: match.userId, code: match.code }, { id: me.id, code: me.code },
        mode, match.topic, lang, scope,
      );
      match.sessionId = sess.id;
      refreshPresenceActivity(s, me.id);
      refreshPresenceActivity(s, match.userId);
      return { matched: true as const, sessionId: sess.id, peerCode: match.code };
    }
    const rec: RequestRec = {
      id: newId("req_"), userId: me.id, code: me.code, mode, role, topic,
      topicNorm: normalizeTopic(topic), lang, scope, country, message,
      status: "open", createdAt: Date.now(), expiresAt: Date.now() + REQUEST_TTL_MS,
      notified: [], notifiedCodes: [],
    };
    // Notify only buddies who can actually take this request (never self,
    // never same-side). Seeker-like requests notify available skill
    // listers; helper-like requests wait for a complementary seeker.
    const modeDef = modeById(mode)!;
    const matching = matchingBuddies(s, rec, blocked);
    if (role === modeDef.roles[0].id) {
      for (const buddy of matching) {
        rec.notified.push(buddy.id);
        rec.notifiedCodes!.push(buddy.code);
        pushEvent(s, buddy.id, "request_notification", {
          requestId: rec.id, mode, topic, message, fromCode: me.code,
          neededRole: complementaryRole(mode, role), expiresAt: rec.expiresAt,
        }, notify);
      }
    }
    s.requests[rec.id] = rec;
    refreshPresenceActivity(s, me.id);
    return {
      matched: false as const, requestId: rec.id,
      mode, role, topic, neededRole: complementaryRole(mode, role),
      matchingOnline: matching.length,
      matchingCodes: matching.map((b) => b.code),
      hint: notifyHint(s, rec, matching.length),
      notified: rec.notified.length, notifiedCodes: rec.notifiedCodes,
      expiresAt: rec.expiresAt,
    };
  });
  await notifyUsers(notify);
  if ("error" in result) return error("Too many requests. Wait a minute.", 429);
  return json(result);
}

async function handleClaim(req: Request, me: AuthedUser, requestId: string): Promise<Response> {
  const gate = adultOnly(me); if (gate) return gate;
  const body = await readJson(req);
  const lang = langOf(body.lang);
  const scope = scopeOf(body.scope);
  const country = detectCountry(req);
  const blocked = await getDb().blockedPairIds(me.id);
  const notify = new Set<string>();

  const { result } = await mutate((s) => {
    const rec = s.requests[requestId];
    if (!rec) return { ok: false as const, reason: "not_open" as const };
    const neededRole = complementaryRole(rec.mode, rec.role) || "";
    const claimer: MatchCandidate = {
      userId: me.id, mode: rec.mode, role: neededRole,
      topicNorm: rec.topicNorm, lang, scope, country,
    };
    const outcome = evaluateClaim(rec, claimer, blocked);
    if (!outcome.ok) return { ok: false as const, reason: outcome.reason };
    rec.status = "claimed";
    rec.claimedBy = me.id;
    const sess = createSession(
      s, notify,
      { id: rec.userId, code: rec.code }, { id: me.id, code: me.code },
      rec.mode, rec.topic, lang, scope,
    );
    rec.sessionId = sess.id;
    for (const uid of [me.id, rec.userId]) {
      if (!s.presence[uid]) {
        s.presence[uid] = {
          id: uid, code: uid === me.id ? me.code : rec.code, country,
          skills: [], available: false, lastSeen: Date.now(),
        };
      }
      refreshPresenceActivity(s, uid);
    }
    // Warm thank-you for everyone else who was notified but arrived late.
    for (const otherId of rec.notified) {
      if (otherId === me.id || otherId === rec.userId) continue;
      pushEvent(s, otherId, "thank_you", { topic: rec.topic, mode: rec.mode }, notify);
    }
    return { ok: true as const, sessionId: sess.id, peerCode: rec.code };
  });
  await notifyUsers(notify);
  if (!result.ok) {
    if (result.reason === "already_claimed") {
      return json({
        error: "Someone is already helping them. Thank you for your interest, buddy! 💛",
        thankYou: true,
      }, 409);
    }
    return error("This request is no longer open.", 409);
  }
  return json(result);
}

async function handleCancelRequest(me: AuthedUser, requestId: string): Promise<Response> {
  const notify = new Set<string>();
  await mutate((s) => {
    const rec = s.requests[requestId];
    if (rec && rec.userId === me.id && rec.status === "open") {
      rec.status = "cancelled";
      // Clear the claim modal on notified helpers promptly (Pusher
      // nudge; their pendingNotices derive from open requests).
      for (const uid of rec.notified) {
        if (uid !== me.id) pushEvent(s, uid, "request_cancelled", { requestId }, notify);
      }
    }
    // Same mutation: a pure seeker drops out of online/board/queue counts
    // immediately. A genuinely Available helper stays counted as helper.
    refreshPresenceActivity(s, me.id);
  });
  await notifyUsers(notify);
  const board = boardCounts(await readState(), me.id, await friendIdSet(me));
  return json({
    ok: true, online: board.online, helpersOnline: board.helpersOnline, waiting: board.waiting, board: board.skills,
    modeWaiting: board.modeWaiting, queueCounts: board.queueCounts,
  });
}

/** One tab closed (pagehide keepalive). Per-tab tracking: only when the
 *  last fresh tab closes do we cancel open queue requests and drop
 *  presence — closing one tab never marks the identity offline while
 *  another tab is open, and reopening restores presence by heartbeat.
 *  An active session is kept for reconnect. */
async function handlePresenceOffline(req: Request, me: AuthedUser): Promise<Response> {
  const body = await readJson(req).catch(() => ({}));
  const tabId = str((body as Record<string, unknown>).tabId, 80) || null;
  const { result: fullyOffline } = await mutate((s) => {
    const offline = removePresenceTab(s, me.id, tabId);
    if (offline) {
      for (const r of Object.values(s.requests)) {
        if (r.userId === me.id && r.status === "open") r.status = "cancelled";
      }
    } else {
      refreshPresenceActivity(s, me.id);
    }
    return offline;
  });
  return json({ ok: true, offline: fullyOffline });
}


/** Red-button Meet: server creates ONE real Google Meet room for this
 *  chat and posts ONE Join card. Repeat/concurrent clicks reuse it. */
async function handleMeet(me: AuthedUser, sessionId: string): Promise<Response> {
  const gate = adultOnly(me); if (gate) return gate;
  for (let attempt = 0; attempt < 60; attempt++) {
    const notify = new Set<string>();
    const { result } = await mutate((s) => {
      const sess = s.sessions[sessionId];
      if (!sess || (sess.a !== me.id && sess.b !== me.id)) return { kind: "error" as const, error: "not_found" as const };
      if (sess.endedAt) return { kind: "error" as const, error: sess.endReason === "time_expired" ? "expired" as const : "ended" as const };
      if (sess.meetLink) {
        let card = (s.messages[sessionId] || []).find((m) => m.kind === "meet" && m.text === sess.meetLink);
        if (!card) {
          card = { id: newId("m_"), sessionId, from: sess.meetBy || me.id, kind: "meet", text: sess.meetLink, at: sess.meetAt || Date.now() };
          (s.messages[sessionId] ||= []).push(card);
          pushEvent(s, sess.a === me.id ? sess.b : sess.a, "message", { sessionId }, notify);
        }
        return { kind: "done" as const, message: card, meetLink: sess.meetLink, reused: true };
      }
      const now = Date.now();
      if (sess.meetClaimId && sess.meetClaimAt && now - sess.meetClaimAt < 30_000) {
        return { kind: "wait" as const };
      }
      if (!rateLimit(s, `meet:${me.id}`, 10)) return { kind: "error" as const, error: "rate" as const };
      sess.meetClaimId = newId("meetclaim_");
      sess.meetClaimAt = now;
      touchSession(sess);
      return { kind: "create" as const, claimId: sess.meetClaimId };
    });
    await notifyUsers(notify);
    if (result.kind === "done") return json({ message: result.message, meetLink: result.meetLink, reused: result.reused });
    if (result.kind === "error") {
      return error(result.error === "rate" ? "Slow down a little."
        : result.error === "expired" ? "This Friend's Discussion has ended. Invite your friend again to open a new conversation."
        : "Chat is not active.", result.error === "rate" ? 429 : 409);
    }
    if (result.kind === "wait") { await new Promise((r) => setTimeout(r, 250)); continue; }
    // We hold the creation claim: mint the real room outside mutate().
    let link: string;
    try {
      link = await createGoogleMeetRoom(sessionId);
    } catch (err) {
      await mutate((s) => {
        const sess = s.sessions[sessionId];
        if (sess && sess.meetClaimId === result.claimId) { sess.meetClaimId = undefined; sess.meetClaimAt = undefined; }
      });
      if (err instanceof MeetNotConfiguredError) {
        return json({ error: "Meet is being set up — please try again soon.", code: "MEET_NOT_CONFIGURED" }, 503);
      }
      return json({ error: "Could not create the Meet room. Please try again.", code: "MEET_CREATE_FAILED" }, 502);
    }
    const notify2 = new Set<string>();
    const { result: done } = await mutate((s) => {
      const sess = s.sessions[sessionId];
      if (!sess) return null;
      const claim = claimMeetLink(sess, me.id, link);
      sess.meetClaimId = undefined; sess.meetClaimAt = undefined;
      let card = (s.messages[sessionId] || []).find((m) => m.kind === "meet" && m.text === claim.link);
      if (!card) {
        card = { id: newId("m_"), sessionId, from: sess.meetBy || me.id, kind: "meet", text: claim.link, at: sess.meetAt || Date.now() };
        const list = (s.messages[sessionId] ||= []);
        list.push(card);
        if (list.length > MAX_MESSAGES_PER_SESSION) list.splice(0, list.length - MAX_MESSAGES_PER_SESSION);
        pushEvent(s, sess.a === me.id ? sess.b : sess.a, "message", { sessionId }, notify2);
      }
      return { message: card, meetLink: claim.link, reused: !claim.created };
    });
    await notifyUsers(notify2);
    if (!done) return error("Chat is not active.", 409);
    return json(done);
  }
  return json({ error: "Meet is being created — please try again in a moment.", code: "MEET_BUSY" }, 503);
}

async function handleMessage(req: Request, me: AuthedUser, sessionId: string): Promise<Response> {
  const body = await readJson(req);
  const kind = str(body.kind, 20) || "text";
  let text = str(body.text, MAX_MESSAGE_LENGTH).trim();
  if (kind === "meet") return handleMeet(me, sessionId);
  if (!text) return error("Empty message.");
  if (kind === "text") {
    if (containsSevereAbuse(text)) return error("Message blocked by the safety filter.", 422);
    text = filterPersonalInfo(text).text;
  } else if (kind === "gif") {
    if (!BANGLA_GIFS.some((g) => g.id === text)) return error("Unknown GIF.");
  } else if (kind === "sticker") {
    if (!STICKERS.some((s) => s.id === text)) return error("Unknown sticker.");
  } else {
    return error("Unknown message kind.");
  }
  const notify = new Set<string>();
  const { result } = await mutate((s) => {
    const sess = s.sessions[sessionId];
    if (!sess || (sess.a !== me.id && sess.b !== me.id)) return { error: "not_found" as const };
    // mutate() pruned first, so a Friend's Discussion past its 30 minutes
    // is already closed and purged here — activity never extends it.
    if (sess.endedAt) {
      return { error: sess.endReason === "time_expired" ? "expired" as const : "ended" as const };
    }
    if (!rateLimit(s, `msg:${me.id}`, 90)) return { error: "rate" as const };
    touchSession(sess);
    const msg: Msg = {
      id: newId("m_"), sessionId, from: me.id,
      kind: kind as Msg["kind"], text, at: Date.now(),
    };
    const list = (s.messages[sessionId] ||= []);
    list.push(msg);
    if (list.length > MAX_MESSAGES_PER_SESSION) list.splice(0, list.length - MAX_MESSAGES_PER_SESSION);
    const peer = sess.a === me.id ? sess.b : sess.a;
    pushEvent(s, peer, "message", { sessionId }, notify);
    return { message: msg };
  });
  await notifyUsers(notify);
  if ("error" in result) {
    return error(
      result.error === "rate" ? "Slow down a little."
        : result.error === "expired"
          ? "This Friend's Discussion has ended. Invite your friend again to open a new conversation."
          : "Chat is not active.",
      result.error === "rate" ? 429 : 409,
    );
  }
  return json(result);
}

async function handleSessionAction(
  req: Request, me: AuthedUser, sessionId: string, action: string,
): Promise<Response> {
  const body = await readJson(req);
  const notify = new Set<string>();
  let friendPair: { a: string; b: string; mode: string; topic: string } | null = null;

  const { result } = await mutate((s) => {
    const sess = s.sessions[sessionId];
    if (!sess || (sess.a !== me.id && sess.b !== me.id)) return { error: "not_found" as const };
    const peer = sess.a === me.id ? sess.b : sess.a;
    const now = Date.now();
    if (sess.endedAt && action !== "end") {
      return { error: sess.endReason === "time_expired" ? "expired" as const : "ended" as const };
    }
    switch (action) {
      case "typing": {
        if (sess.a === me.id) sess.aTypingUntil = now + 4000; else sess.bTypingUntil = now + 4000;
        pushEvent(s, peer, "typing", { sessionId }, notify);
        return { ok: true as const };
      }
      case "seen": {
        // Advance only to the newest peer message; repeat polls with
        // nothing new change nothing and write nothing.
        const latestPeer = (s.messages[sessionId] || [])
          .reduce((max, m) => (m.from === peer && m.at > max ? m.at : max), 0);
        const before = sess.a === me.id ? sess.seenByA : sess.seenByB;
        if (sess.a === me.id) { if (latestPeer > sess.seenByA) sess.seenByA = latestPeer; }
        else if (latestPeer > sess.seenByB) sess.seenByB = latestPeer;
        // Nudge the peer so the seen tick lands instantly with Pusher
        // (fallback polling is relaxed to 15s in chat when connected).
        if (latestPeer > before) pushEvent(s, peer, "seen", { sessionId }, notify);
        return { ok: true as const };
      }
      case "reaction": {
        const msg = (s.messages[sessionId] || []).find((m) => m.id === str(body.messageId, 60));
        if (!msg) return { error: "not_found" as const };
        // Any single keyboard emoji; same again removes mine, a different
        // one replaces mine. Text/links/multi-emoji are rejected.
        if (!isSingleEmoji(body.emoji)) return { error: "emoji" as const };
        const reactions = toggleReaction(msg, me.id, body.emoji);
        pushEvent(s, peer, "message", { sessionId }, notify);
        return { ok: true as const, reactions };
      }
      case "end": {
        endSession(s, notify, sess, me.id);
        refreshPresenceActivity(s, sess.a);
        refreshPresenceActivity(s, sess.b);
        return { ok: true as const };
      }
      case "friend": {
        const act = str(body.action, 20);
        if (act !== "decline" && !canUsePrivate(me.ageBand)) return { error: "age" as const };
        const unlocked = sessionActiveMs(sess, now) >= FRIEND_UNLOCK_SECONDS * 1000;
        if (act === "request") {
          if (!unlocked && sess.friendState !== "friends") return { error: "locked" as const };
          if (sess.friendState === "none" || sess.friendState === "declined") {
            sess.friendState = sess.a === me.id ? "a_requested" : "b_requested";
            pushEvent(s, peer, "friend_request", { sessionId }, notify);
          }
          return { ok: true as const, friendState: sess.friendState };
        }
        if (act === "accept") {
          const incoming =
            (sess.friendState === "a_requested" && sess.b === me.id) ||
            (sess.friendState === "b_requested" && sess.a === me.id);
          if (!incoming) return { error: "no_request" as const };
          sess.friendState = "friends";
          friendPair = { a: sess.a, b: sess.b, mode: sess.mode, topic: sess.topic };
          pushEvent(s, peer, "friend_added", { sessionId, friendId: me.id }, notify);
          pushEvent(s, me.id, "friend_added", { sessionId, friendId: peer }, notify);
          return { ok: true as const, friendState: "friends" as const };
        }
        if (act === "dismiss") {
          // "Not now" on the 2:00 prompt: remember per user for this
          // session only. The buddy is unaffected and can still ask;
          // the quiet Add-friend option stays in the chat status bar.
          const list = (sess.friendPromptDismissedBy ||= []);
          if (!list.includes(me.id)) list.push(me.id);
          return { ok: true as const, friendState: "dismissed" as const };
        }
        if (act === "decline") {
          sess.friendState = "declined";
          pushEvent(s, peer, "friend_declined", { sessionId }, notify);
          return { ok: true as const };
        }
        return { error: "bad_action" as const };
      }
      default:
        return { error: "unknown" as const };
    }
  });
  if (friendPair) {
    const fp = friendPair as { a: string; b: string; mode: string; topic: string };
    await getDb().addFriendship(fp.a, fp.b, fp.mode, fp.topic);
  }
  await notifyUsers(notify);
  if ("error" in result) {
    return error(
      result.error === "expired"
        ? "This Friend's Discussion has ended. Invite your friend again to open a new conversation."
        : result.error === "locked"
        ? `Friend unlock opens after ${FRIEND_UNLOCK_SECONDS / 60}:00 of active chat.`
        : result.error === "emoji"
          ? "Pick one emoji to react with."
          : result.error === "age"
          ? "Adding friends is 18+. The Kindness Wall is public and open from 14+."
          : "Action not available.",
      409,
    );
  }
  return json(result);
}

async function handleReport(req: Request, me: AuthedUser): Promise<Response> {
  const body = await readJson(req);
  const sessionId = str(body.sessionId, 60);
  const reason = str(body.reason, 40) || "other";
  const state = await readState();
  const sess = state.sessions[sessionId];
  if (!sess || (sess.a !== me.id && sess.b !== me.id)) return error("Chat not found.", 404);
  const reportedId = sess.a === me.id ? sess.b : sess.a;
  const snapshot = (state.messages[sessionId] || []).slice(-50)
    .map((m) => ({ from: m.from === me.id ? "reporter" : "reported", kind: m.kind, text: m.text, at: m.at }));
  await getDb().addReport({
    id: newId("rep_"), reporterId: me.id, reportedId, reason,
    mode: sess.mode, topic: sess.topic, messages: snapshot,
    at: Date.now(), status: "open",
  });
  const notify = new Set<string>();
  await mutate((s) => {
    const live = s.sessions[sessionId];
    if (live) {
      endSession(s, notify, live, me.id);
      refreshPresenceActivity(s, live.a);
      refreshPresenceActivity(s, live.b);
    }
  });
  await notifyUsers(notify);
  return json({ ok: true });
}

async function handleBlock(req: Request, me: AuthedUser): Promise<Response> {
  const body = await readJson(req);
  let blockedId = str(body.userId, 80);
  const sessionId = str(body.sessionId, 60);
  const state = await readState();
  if (!blockedId && sessionId) {
    const sess = state.sessions[sessionId];
    if (sess && (sess.a === me.id || sess.b === me.id)) {
      blockedId = sess.a === me.id ? sess.b : sess.a;
    }
  }
  if (!blockedId || blockedId === me.id) return error("Nothing to block.");
  await getDb().addBlock(me.id, blockedId);
  await getDb().removeFriendship(me.id, blockedId);
  const notify = new Set<string>();
  await mutate((s) => {
    for (const sess of Object.values(s.sessions)) {
      if (!sess.endedAt && ((sess.a === me.id && sess.b === blockedId) || (sess.b === me.id && sess.a === blockedId))) {
        endSession(s, notify, sess, me.id);
        refreshPresenceActivity(s, sess.a);
        refreshPresenceActivity(s, sess.b);
      }
    }
  });
  await notifyUsers(notify);
  return json({ ok: true });
}


// ------------------------------------------------------------ feedback
/** Feedback / help requests: stored in Neon first (nothing lost), then
 *  emailed to the owner via the free relay. Identity is optional — a
 *  stuck user may not have one yet — but attached when present. */
async function handleFeedback(req: Request): Promise<Response> {
  const body = await readJson(req);
  const validated = validateFeedback(body);
  if (!validated.ok) {
    if ("honeypot" in validated) return json({ ok: true }); // bot: pretend success
    return error(validated.error, 422);
  }
  const me = await requireAuth(req).catch(() => null);
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0] || "local";
  const allowed = await mutate((s) =>
    rateLimit(s, `feedback-ip:${ip}`, 5, 10 * 60_000) &&
    (!me || rateLimit(s, `feedback:${me.id}`, 5, 10 * 60_000)));
  if (!allowed.result) {
    return error("You've sent a few messages already — please wait a little before sending another.", 429);
  }
  const row = {
    id: newId("fb_"),
    category: validated.value.category,
    message: validated.value.message,
    replyEmail: validated.value.replyEmail,
    name: validated.value.name,
    buddyId: me?.id ?? null,
    buddyCode: me?.code ?? null,
    context: validated.value.context,
    emailed: false,
    at: Date.now(),
  };
  await getDb().addFeedback(row);
  const relay = await sendFeedbackEmail({
    ...validated.value, id: row.id, buddyCode: row.buddyCode, at: row.at,
  });
  if (relay.ok) {
    await getDb().setFeedbackEmailed(row.id, true).catch(() => undefined);
  } else {
    // Stored copy in Neon + /admin is the fallback; never fail the user.
    console.error("Feedback email relay failed", row.id, relay.detail);
  }
  return json({ ok: true, id: row.id, emailed: relay.ok, relay: relay.detail.slice(0, 200) });
}

// ------------------------------------------------------------ router
export async function handleApi(req: Request, parts: string[]): Promise<Response> {
  const method = req.method;
  const [head, arg, sub] = parts;

  if (head === "identity" && method === "POST") return handleIdentity(req);
  // One-time Google Meet authorization (mother account, browser flow).
  // Unauthenticated by design: state HMAC + mother-email verification +
  // refuse-overwrite guard it; token is stored server-side only.
  if (head === "google-meet" && arg === "start" && method === "GET") {
    return handleGoogleMeetStart(req);
  }
  if (head === "google-meet" && arg === "callback" && method === "GET") {
    return handleGoogleMeetCallback(req);
  }
  if (head === "public" && method === "GET") {
    const viewer = await requireAuth(req).catch(() => null);
    const state = await readState();
    const board = boardCounts(state, viewer?.id,
      viewer ? await friendIdSet(viewer) : new Set());
    return json({
      online: board.online, helpersOnline: board.helpersOnline, waiting: board.waiting, board: board.skills, modeWaiting: board.modeWaiting,
      queueCounts: board.queueCounts,
      transport: pusherConfigured() ? "pusher+polling" : "polling",
      // Safe health signal: backend kinds only, never env values.
      backends: { store: getStore().kind, db: getDb().kind },
    });
  }
  if (head === "wall" && method === "GET") {
    return json({ posts: await getDb().listWallPosts(50) });
  }
  if (head === "feedback" && method === "POST") return handleFeedback(req);
  if (head === "admin" && arg === "feedback" && method === "GET") {
    const secret = process.env.ADMIN_SECRET;
    if (!secret || req.headers.get("x-admin-secret") !== secret) {
      return error("Admin secret required.", 401);
    }
    return json({ feedback: await getDb().listFeedback(100) });
  }
  if (head === "admin" && arg === "reports" && method === "GET") {
    const secret = process.env.ADMIN_SECRET;
    if (!secret || req.headers.get("x-admin-secret") !== secret) {
      return error("Admin secret required.", 401);
    }
    return json({ reports: await getDb().listReports(100) });
  }

  const me = await requireAuth(req);
  if (!me) return error("Something went wrong starting your anonymous session — please try again.", 401);

  if (head === "sync" && method === "GET") return handleSync(req, me);
  if (head === "age" && method === "POST") {
    // Session age choice is synced to the identity so API gates enforce it.
    const body = await readJson(req);
    if (!isAgeBand(body.ageBand) || body.rulesConfirmed !== true) {
      return error("Confirm your age (14–17 or 18+) and the kindness rules to continue.", 403);
    }
    await getDb().setAgeBand(me.id, body.ageBand);
    if (!canUsePrivate(body.ageBand)) {
      // Downgrading to 14–17 immediately unlists skills/availability.
      await mutate((s) => {
        const p = s.presence[me.id];
        if (p) { p.skills = []; p.available = false; }
        for (const r of Object.values(s.requests)) {
          if (r.userId === me.id && r.status === "open") r.status = "cancelled";
        }
        refreshPresenceActivity(s, me.id);
      });
    }
    return json({ ok: true, ageBand: body.ageBand });
  }
  if (head === "presence" && arg === "offline" && method === "POST") return handlePresenceOffline(req, me);
  if (head === "presence" && method === "POST") return handlePresence(req, me);
  if (head === "requests" && !arg && method === "POST") return handleCreateRequest(req, me);
  if (head === "requests" && arg && sub === "claim" && method === "POST") return handleClaim(req, me, arg);
  if (head === "requests" && arg && !sub && method === "DELETE") return handleCancelRequest(me, arg);
  if (head === "sessions" && arg && sub === "message" && method === "POST") return handleMessage(req, me, arg);
  if (head === "sessions" && arg && sub && method === "POST") return handleSessionAction(req, me, arg, sub);
  if (head === "report" && method === "POST") return handleReport(req, me);
  if (head === "block" && method === "POST") return handleBlock(req, me);

  if (head === "friends" && method === "GET") {
    if (!canUsePrivate(me.ageBand)) return json({ friends: [], ageBand: me.ageBand });
    const state = await readState();
    const friends = await getDb().listFriends(me.id);
    return json({
      friends: friends.map((f) => ({ ...f, online: Boolean(state.presence[f.friendId]) })),
    });
  }
  if (head === "friends" && arg === "nickname" && method === "POST") {
    const gate = adultOnly(me); if (gate) return gate;
    const body = await readJson(req);
    await getDb().setNickname(me.id, str(body.friendId, 80), str(body.nickname, 40).trim());
    return json({ ok: true });
  }
  if (head === "friends" && method === "DELETE") {
    const body = await readJson(req);
    await getDb().removeFriendship(me.id, str(body.friendId, 80));
    return json({ ok: true });
  }
  if (head === "friends" && arg === "invite" && method === "POST") {
    const gate = adultOnly(me); if (gate) return gate;
    const body = await readJson(req);
    const friendId = str(body.friendId, 80);
    if (!(await getDb().areFriends(me.id, friendId))) return error("Not friends.", 403);
    const friendIdentity = await getDb().getIdentity(friendId);
    if (!friendIdentity || !canUsePrivate(friendIdentity.ageBand)) {
      return error("That buddy is not available for private chat.", 403);
    }
    const notify = new Set<string>();
    const { result } = await mutate((s) => {
      if (!rateLimit(s, `invite:${me.id}:${friendId}`, 10)) {
        return { online: false, queued: false as const, error: "rate" as const };
      }
      // Always queue with expiry, even if presence is stale/missing
      // (e.g. friend just reopened the site in a new tab): the invite
      // shows when they open/sync within the window. Never dropped.
      return queueFriendInvite(
        s, { id: me.id, code: me.code }, friendId, FRIEND_DISCUSSION_TOPIC, notify,
      );
    });
    if (!result.queued) return error("Slow down — invitation already sent.", 429);
    await notifyUsers(notify);
    return json(result);
  }
  if (head === "friends" && arg === "invite-accept" && method === "POST") {
    const gate = adultOnly(me); if (gate) return gate;
    const body = await readJson(req);
    const fromId = str(body.fromId, 80);
    if (!(await getDb().areFriends(me.id, fromId))) return error("Not friends.", 403);
    const from = await getDb().getIdentity(fromId);
    const notify = new Set<string>();
    const { result } = await mutate((s) => {
      // Double-accept (double tap / two tabs): return the discussion that
      // is already open, never create a duplicate. Any still-pending
      // invite for it is consumed so it cannot open a second one later.
      const existing = activeFriendDiscussion(s, me.id, fromId);
      if (existing) {
        consumeFriendInvite(s, fromId, me.id);
        return {
          sessionId: existing.id, topic: existing.topic, friendChat: true,
          expiresAt: existing.expiresAt,
          remainingMs: discussionRemainingMs(existing),
        };
      }
      // Guard: accepting requires a pending, unexpired invite from this
      // friend to me, consumed atomically in this same mutation. An
      // uninvited, expired, or wrong-direction accept opens nothing.
      if (!consumeFriendInvite(s, fromId, me.id)) return null;
      const sess = createSession(
        s, notify,
        { id: fromId, code: from?.code || "buddy" }, { id: me.id, code: me.code },
        "help-exchange", FRIEND_DISCUSSION_TOPIC, "both", "worldwide", true,
      );
      refreshPresenceActivity(s, me.id);
      refreshPresenceActivity(s, fromId);
      return {
        sessionId: sess.id, topic: sess.topic, friendChat: true,
        expiresAt: sess.expiresAt, remainingMs: discussionRemainingMs(sess),
      };
    });
    if (!result) {
      return error("That invitation is no longer available. Ask your friend to invite you again.", 409);
    }
    await notifyUsers(notify);
    return json(result);
  }

  if (head === "wall" && method === "POST" && !arg) {
    const body = await readJson(req);
    const text = filterPersonalInfo(str(body.text, 500).trim()).text;
    if (!text) return error("Write something kind first.");
    if (containsSevereAbuse(text)) return error("Blocked by the safety filter.", 422);
    const notify = new Set<string>();
    const allowed = await mutate((s) => rateLimit(s, `wall:${me.id}`, 6));
    void notify;
    if (!allowed.result) return error("Slow down — a few kind notes per minute is plenty.", 429);
    const post = { id: newId("wall_"), authorId: me.id, authorCode: me.code, text, at: Date.now() };
    await getDb().addWallPost(post);
    return json({ post: { ...post, replies: [] } });
  }
  if (head === "wall" && arg && sub === "reply" && method === "POST") {
    const body = await readJson(req);
    const text = filterPersonalInfo(str(body.text, 500).trim()).text;
    if (!text) return error("Write a supportive reply first.");
    if (containsSevereAbuse(text)) return error("Blocked by the safety filter.", 422);
    const ok = await getDb().addWallReply(arg, {
      id: newId("wr_"), authorId: me.id, authorCode: me.code, text, at: Date.now(),
    });
    if (!ok) return error("Post not found.", 404);
    return json({ ok: true });
  }

  if (head === "pusher" && arg === "auth" && method === "POST") {
    const form = await req.formData().catch(() => null);
    const socketId = String(form?.get("socket_id") || "");
    const channel = String(form?.get("channel_name") || "");
    const auth = await authorizeChannel(socketId, channel, me.id);
    if (!auth) return error("Channel not authorized.", 403);
    return json(auth);
  }

  return error("Not found.", 404);
}

export { modeById };
