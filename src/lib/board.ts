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
export function boardCounts(state: AppState, excludeId?: string | null) {
  const skills = new Map<string, { skill: string; online: number; waiting: number; modes: Set<string> }>();
  const ensure = (skill: string) => {
    const key = normalizeTopic(skill);
    if (!skills.has(key)) skills.set(key, { skill, online: 0, waiting: 0, modes: new Set() });
    return skills.get(key)!;
  };
  let online = 0;
  for (const p of Object.values(state.presence)) {
    if (p.id === excludeId) continue;
    if (isCountedOnline(state, p)) online += 1;
    if (!p.available) continue;
    for (const skill of p.skills) ensure(skill).online += 1;
  }
  const modeWaiting: Record<string, number> = {};
  const queueCounts: Record<string, Record<string, number>> = {};
  for (const r of Object.values(state.requests)) {
    if (r.status !== "open" || r.userId === excludeId) continue;
    const row = ensure(r.topic);
    row.waiting += 1;
    row.modes.add(r.mode);
    modeWaiting[r.mode] = (modeWaiting[r.mode] || 0) + 1;
    (queueCounts[r.mode] ||= {})[r.role] = (queueCounts[r.mode][r.role] || 0) + 1;
  }
  return {
    online,
    skills: [...skills.values()]
      .filter((s) => s.online + s.waiting > 0)
      .map((s) => ({ skill: s.skill, online: s.online, waiting: s.waiting, modes: [...s.modes] }))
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
  };
}
