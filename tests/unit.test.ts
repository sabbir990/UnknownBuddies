import { describe, expect, it } from "vitest";
import {
  MODES, complementaryRole, languagesCompatible, scopesCompatible,
} from "../shared/constants";
import { parseMeetLink } from "../shared/content";
import { filterPersonalInfo } from "../shared/filter";
import { evaluateClaim, findMatch, requestsCompatible, type MatchCandidate } from "../src/lib/matching";
import type { RequestRec } from "../src/lib/state";

const base: MatchCandidate = {
  userId: "u_a", mode: "help-exchange", role: "seeker",
  topicNorm: "programming", lang: "both", scope: "worldwide", country: "BD",
};
const helper: MatchCandidate = { ...base, userId: "u_b", role: "helper" };
const noBlocks = new Set<string>();

function rec(partial: Partial<RequestRec>): RequestRec {
  return {
    id: "req_1", userId: "u_a", code: "tea-123", mode: "help-exchange",
    role: "seeker", topic: "Programming", topicNorm: "programming",
    lang: "both", scope: "worldwide", country: "BD", message: "",
    status: "open", createdAt: 1, expiresAt: Date.now() + 60000, notified: [],
    ...partial,
  };
}

describe("seven modes", () => {
  it("has the approved modes in order with phases", () => {
    expect(MODES.map((m) => m.id)).toEqual([
      "help-exchange", "study-together", "skill-swap", "mock-interview",
      "newcomer-buddy", "ask-a-local", "kindness-wall",
    ]);
    expect(MODES.filter((m) => m.phase === "launch").map((m) => m.id))
      .toEqual(["help-exchange", "study-together"]);
  });
  it("every mode has a complementary role pair", () => {
    for (const m of MODES) {
      expect(complementaryRole(m.id, m.roles[0].id)).toBe(m.roles[1].id);
      expect(complementaryRole(m.id, m.roles[1].id)).toBe(m.roles[0].id);
    }
    expect(complementaryRole("help-exchange", "candidate")).toBeNull();
  });
});

describe("strict matching", () => {
  it("seeker matches helper in same mode + topic", () => {
    expect(requestsCompatible(base, helper, noBlocks)).toBe(true);
  });
  it("never falls back to a different mode", () => {
    expect(requestsCompatible(base, { ...helper, mode: "study-together", role: "partner" }, noBlocks)).toBe(false);
  });
  it("never falls back to a different topic", () => {
    expect(requestsCompatible(base, { ...helper, topicNorm: "math" }, noBlocks)).toBe(false);
  });
  it("same role does not match (complementary only)", () => {
    expect(requestsCompatible(base, { ...helper, role: "seeker" }, noBlocks)).toBe(false);
  });
  it("candidate matches interviewer, not another candidate", () => {
    const candidate: MatchCandidate = {
      userId: "u_a", mode: "mock-interview", role: "candidate",
      topicNorm: "software job", lang: "en", scope: "worldwide", country: "US",
    };
    expect(requestsCompatible(candidate, { ...candidate, userId: "u_b", role: "interviewer" }, noBlocks)).toBe(true);
    expect(requestsCompatible(candidate, { ...candidate, userId: "u_b" }, noBlocks)).toBe(false);
  });
  it("language must be compatible", () => {
    expect(languagesCompatible("both", "bn")).toBe(true);
    expect(requestsCompatible({ ...base, lang: "bn" }, { ...helper, lang: "en" }, noBlocks)).toBe(false);
  });
  it("blocked users never match", () => {
    expect(requestsCompatible(base, helper, new Set(["u_b"]))).toBe(false);
  });
  it("self never matches", () => {
    expect(requestsCompatible(base, { ...helper, userId: "u_a" }, noBlocks)).toBe(false);
  });
  it("findMatch returns the oldest compatible request", () => {
    const older = rec({ id: "req_old", createdAt: 1 });
    const newer = rec({ id: "req_new", userId: "u_c", createdAt: 2 });
    const wrongTopic = rec({ id: "req_math", userId: "u_d", topicNorm: "math", createdAt: 0 });
    expect(findMatch(helper, [newer, wrongTopic, older], noBlocks)?.id).toBe("req_old");
    expect(findMatch(helper, [wrongTopic], noBlocks)).toBeNull();
  });
});

describe("worldwide / Bangladesh-only scope", () => {
  it("worldwide pairs across countries", () => {
    expect(scopesCompatible("worldwide", "US", "worldwide", "BD")).toBe(true);
  });
  it("BD-only requires both detected in BD", () => {
    expect(scopesCompatible("bd-only", "BD", "worldwide", "BD")).toBe(true);
    expect(scopesCompatible("bd-only", "BD", "worldwide", "US")).toBe(false);
    expect(scopesCompatible("worldwide", "US", "bd-only", "BD")).toBe(false);
    expect(scopesCompatible("bd-only", null, "bd-only", "BD")).toBe(false);
  });
  it("scope is enforced inside matching", () => {
    const bdSeeker = { ...base, scope: "bd-only" as const, country: "BD" };
    expect(requestsCompatible(bdSeeker, { ...helper, country: "US" }, noBlocks)).toBe(false);
    expect(requestsCompatible(bdSeeker, { ...helper, country: "BD" }, noBlocks)).toBe(true);
  });
});

describe("first-to-enter claim", () => {
  it("first claimer wins; second gets already_claimed", () => {
    const request = rec({});
    expect(evaluateClaim(request, helper, noBlocks)).toEqual({ ok: true });
    const claimed = rec({ status: "claimed", claimedBy: "u_b" });
    expect(evaluateClaim(claimed, { ...helper, userId: "u_c" }, noBlocks))
      .toEqual({ ok: false, reason: "already_claimed" });
  });
  it("requester cannot claim their own request", () => {
    expect(evaluateClaim(rec({}), { ...helper, userId: "u_a" }, noBlocks).ok).toBe(false);
  });
  it("incompatible claimer is rejected", () => {
    expect(evaluateClaim(rec({}), { ...helper, topicNorm: "math" }, noBlocks))
      .toEqual({ ok: false, reason: "incompatible" });
  });
  it("expired/cancelled requests cannot be claimed", () => {
    expect(evaluateClaim(rec({ status: "expired" }), helper, noBlocks).ok).toBe(false);
    expect(evaluateClaim(rec({ status: "cancelled" }), helper, noBlocks).ok).toBe(false);
  });
});

describe("personal-info filter", () => {
  it("masks Bangladeshi phone numbers, emails and links", () => {
    expect(filterPersonalInfo("call 01712345678").text).not.toContain("01712345678");
    expect(filterPersonalInfo("mail a@b.com").text).not.toContain("a@b.com");
    expect(filterPersonalInfo("see https://example.com/x").text).not.toContain("example.com");
  });
  it("leaves normal chat alone", () => {
    const r = filterPersonalInfo("Bangladesh played well today, tea?");
    expect(r.text).toBe("Bangladesh played well today, tea?");
    expect(r.flagged).toEqual([]);
  });
});

describe("Google Meet link validation", () => {
  it("accepts real meet links and normalizes them", () => {
    expect(parseMeetLink("https://meet.google.com/abc-defg-hij"))
      .toBe("https://meet.google.com/abc-defg-hij");
    expect(parseMeetLink("meet.google.com/ABC-DEFG-HIJ"))
      .toBe("https://meet.google.com/abc-defg-hij");
  });
  it("rejects lookalikes and other links", () => {
    expect(parseMeetLink("https://meet.google.com.evil.com/abc-defg-hij")).toBeNull();
    expect(parseMeetLink("https://example.com/abc-defg-hij")).toBeNull();
    expect(parseMeetLink("https://meet.google.com/new")).toBeNull();
    expect(parseMeetLink("call me maybe")).toBeNull();
  });
});
