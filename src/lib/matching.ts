import {
  complementaryRole, languagesCompatible, normalizeTopic, scopesCompatible,
} from "@shared/constants";
import type { RequestRec } from "./state";

/**
 * Strict matching rules. A pair forms ONLY when:
 * - same mode (never falls back to a different mode),
 * - same topic/skill (normalized exact match, no fuzzy fallback),
 * - complementary roles (seeker↔helper, candidate↔interviewer, …),
 * - language compatible, scope compatible (BD-only needs both in BD),
 * - different users, neither blocked the other.
 */
export interface MatchCandidate {
  userId: string;
  mode: string;
  role: string;
  topicNorm: string;
  lang: RequestRec["lang"];
  scope: RequestRec["scope"];
  country: string | null;
}

export function requestsCompatible(
  a: MatchCandidate, b: MatchCandidate, blockedIds: Set<string>,
): boolean {
  if (a.userId === b.userId) return false;
  if (blockedIds.has(b.userId)) return false;
  if (a.mode !== b.mode) return false;
  if (a.topicNorm !== b.topicNorm) return false;
  if (complementaryRole(a.mode, a.role) !== b.role) return false;
  if (!languagesCompatible(a.lang, b.lang)) return false;
  if (!scopesCompatible(a.scope, a.country, b.scope, b.country)) return false;
  return true;
}

/** Oldest compatible open request for `incoming`, or null. */
export function findMatch(
  incoming: MatchCandidate,
  open: RequestRec[],
  blockedIds: Set<string>,
): RequestRec | null {
  const sorted = [...open]
    .filter((r) => r.status === "open")
    .sort((x, y) => x.createdAt - y.createdAt);
  for (const r of sorted) {
    if (requestsCompatible(incoming, r, blockedIds)) return r;
  }
  return null;
}

export type ClaimOutcome =
  | { ok: true }
  | { ok: false; reason: "already_claimed" | "not_open" | "self" | "incompatible" };

/**
 * First-to-enter claim. Pure check against the current record; the caller
 * runs it inside the CAS mutate() so two simultaneous claims cannot both win.
 */
export function evaluateClaim(
  request: RequestRec,
  claimer: MatchCandidate,
  blockedIds: Set<string>,
): ClaimOutcome {
  if (request.userId === claimer.userId) return { ok: false, reason: "self" };
  if (request.status === "claimed") return { ok: false, reason: "already_claimed" };
  if (request.status !== "open") return { ok: false, reason: "not_open" };
  if (!requestsCompatible(request, claimer, blockedIds)) {
    return { ok: false, reason: "incompatible" };
  }
  return { ok: true };
}

export function topicNormOf(topic: string): string {
  return normalizeTopic(topic);
}
