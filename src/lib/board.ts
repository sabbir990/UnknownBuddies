import {
  complementaryRole, modeById, normalizeTopic, scopesCompatible,
  type Scope,
} from "@shared/constants";
import type { AppState, Presence, RequestRec } from "./state";

/** Counted in the public "buddies online" number only when matchable:
 *  an available helper, a buddy with an open queue request, or a buddy in
 *  an active session. Idle browsing (including right after cancelling a
 *  search) is site presence for friends, never a ghost online buddy. */
export function isCountedOnline(state: AppState, p: Presence): boolean {
  if (p.available) return true;
  if (Object.values(state.requests).some((r) => r.userId === p.id && r.status === "open")) return true;
  return Object.values(state.sessions).some(
    (sess) => !sess.endedAt && (sess.a === p.id || sess.b === p.id),
  );
}

/** Live board / queue aggregates, always excluding the viewer when known:
 *  you never see your own skills, your own queue spot, or yourself in the
 *  online count — you can't help yourself. */
export interface BoardFriend { friendId: string; code: string }

export function boardCounts(
  state: AppState, excludeId?: string | null, friendIds: Set<string> = new Set(),
) {
  const skills = new Map<string, {
    skill: string; online: number; waiting: number; listed: number;
    modes: Set<string>; friends: Map<string, BoardFriend>;
  }>();
  const ensure = (skill: string) => {
    const key = normalizeTopic(skill);
    if (!skills.has(key)) {
      skills.set(key, { skill, online: 0, waiting: 0, listed: 0, modes: new Set(), friends: new Map() });
    }
    return skills.get(key)!;
  };
  // Counter definitions (all unique PEOPLE, self excluded, same presence
  // grace — pruneState already dropped expired presence):
  //  online        = other buddies matchable now (Available helper, open
  //                  queue request, or active session)
  //  helpersOnline = other buddies Available with >=1 listed skill.
  //                  Strict subset of `online`: one helper with 8 skills
  //                  is ONE helper, never 8. (Dashboard previously summed
  //                  per-skill board rows, showing 8 helpers vs 3 online.)
  //  waiting       = other buddies with an open queue request (unique
  //                  people, also a subset of `online`).
  // Per-skill board rows are skill listings and may sum higher.
  let online = 0;
  let helpersOnline = 0;
  for (const p of Object.values(state.presence)) {
    if (p.id === excludeId) continue;
    if (isCountedOnline(state, p)) online += 1;
    if (p.available && p.skills.length > 0) helpersOnline += 1;
    const seenSkills = new Set<string>();
    for (const skill of p.skills) {
      const norm = normalizeTopic(skill);
      if (seenSkills.has(norm)) continue;
      seenSkills.add(norm);
      const row = ensure(skill);
      // Listed but Available off must still be VISIBLE on the board as
      // "listed" — silently hiding them made seekers think nobody with
      // the skill exists (only the friend who had Available on showed).
      if (p.available) row.online += 1;
      else row.listed += 1;
      // Already my friend and listed here: flag them (code only, which a
      // friend already knows) so the board can offer a direct Invite
      // instead of any friend-request option.
      if (friendIds.has(p.id)) row.friends.set(p.id, { friendId: p.id, code: p.code });
    }
  }
  const modeWaiting: Record<string, number> = {};
  const queueCounts: Record<string, Record<string, number>> = {};
  const waitingPeople = new Set<string>();
  for (const r of Object.values(state.requests)) {
    if (r.status !== "open" || r.userId === excludeId) continue;
    waitingPeople.add(r.userId);
    const row = ensure(r.topic);
    row.waiting += 1;
    row.modes.add(r.mode);
    if (friendIds.has(r.userId)) row.friends.set(r.userId, { friendId: r.userId, code: r.code });
    modeWaiting[r.mode] = (modeWaiting[r.mode] || 0) + 1;
    (queueCounts[r.mode] ||= {})[r.role] = (queueCounts[r.mode][r.role] || 0) + 1;
  }
  return {
    online,
    helpersOnline,
    waiting: waitingPeople.size,
    skills: [...skills.values()]
      .filter((s) => s.online + s.waiting + s.listed > 0)
      .map((s) => ({
        skill: s.skill, online: s.online, waiting: s.waiting, listed: s.listed,
        modes: [...s.modes], friends: [...s.friends.values()],
      }))
      .sort((a, b) => b.online + b.waiting - (a.online + a.waiting)),
    modeWaiting,
    queueCounts,
  };
}

export interface MatchingBuddy { id: string; code: string }

/** Buddies who can actually take this request right now (never self):
 *  - seeker-like role (first role): available buddies who listed the topic;
 *  - helper-like role: open complementary requests for the same topic. */
export function matchingBuddies(
  state: AppState,
  req: { userId: string; mode: string; role: string; topicNorm: string; scope: Scope; country: string | null },
  blocked: Set<string> = new Set(),
): MatchingBuddy[] {
  const mode = modeById(req.mode);
  if (!mode) return [];
  const neededRole = complementaryRole(req.mode, req.role);
  if (!neededRole) return [];
  if (req.role === mode.roles[0].id) {
    return Object.values(state.presence)
      .filter((p) => p.id !== req.userId && p.available && !blocked.has(p.id))
      .filter((p) => p.skills.some((sk) => normalizeTopic(sk) === req.topicNorm))
      .filter((p) => scopesCompatible(req.scope, req.country, "worldwide", p.country))
      .map((p) => ({ id: p.id, code: p.code }));
  }
  return Object.values(state.requests)
    .filter((r) => r.status === "open" && r.userId !== req.userId && !blocked.has(r.userId))
    .filter((r) => r.mode === req.mode && r.role === neededRole && r.topicNorm === req.topicNorm)
    .filter((r) => scopesCompatible(req.scope, req.country, r.scope, r.country))
    .map((r) => ({ id: r.userId, code: r.code }));
}

/** Why nobody was notified, so "0 notified" is never a silent mystery:
 *  - "self": the only listed matching buddy is YOU (same browser in both
 *    windows shares one identity; you can't notify/help yourself).
 *  - "not-available": matching buddies listed the skill but their
 *    Available toggle is off, so they are not notified.
 *  - "none": genuinely nobody matching is around yet. */
export type NotifyHint = "self" | "not-available" | "none" | null;
export function notifyHint(
  state: AppState,
  req: { userId: string; mode: string; role: string; topicNorm: string },
  matchingCount: number,
): NotifyHint {
  const mode = modeById(req.mode);
  if (!mode || req.role !== mode.roles[0].id || matchingCount > 0) return null;
  const listed = Object.values(state.presence)
    .filter((p) => p.skills.some((sk) => normalizeTopic(sk) === req.topicNorm));
  if (listed.some((p) => p.id === req.userId && p.available)) return "self";
  if (listed.length) return "not-available";
  return "none";
}

/** Specific finding-stage view for my open request. */
export function requestView(state: AppState, rec: RequestRec, blocked: Set<string> = new Set()) {
  const matching = matchingBuddies(state, rec, blocked);
  const notifiedCodes = rec.notifiedCodes?.length
    ? rec.notifiedCodes
    : rec.notified.map((id) => state.presence[id]?.code).filter((c): c is string => Boolean(c));
  return {
    id: rec.id, mode: rec.mode, role: rec.role, topic: rec.topic,
    neededRole: complementaryRole(rec.mode, rec.role),
    expiresAt: rec.expiresAt,
    matchingOnline: matching.length,
    matchingCodes: matching.map((m) => m.code),
    notified: rec.notified.length,
    notifiedCodes,
    hint: notifyHint(state, rec, matching.length),
  };
}
