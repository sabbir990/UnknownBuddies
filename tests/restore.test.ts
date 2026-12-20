import { describe, expect, it } from "vitest";
import { decideRestoreScreen, type RestoreInput } from "../src/lib/restore";

const base: RestoreInput = {
  firstSync: false,
  current: "home",
  session: null,
  newMatchedId: null,
  newEndedIds: [],
  dismissedEndedId: null,
  knownSessionId: null,
};

describe("decideRestoreScreen (blank-after-reload regression)", () => {
  it("reload after peer exited: replayed matched + ended session -> ended, never blank chat", () => {
    expect(decideRestoreScreen({
      ...base, firstSync: true, session: { id: "s1", ended: true },
      newMatchedId: "s1", newEndedIds: ["s1"],
    })).toBe("ended");
  });

  it("reload with purged session: replayed matched, no session record -> ended once", () => {
    expect(decideRestoreScreen({
      ...base, firstSync: true, newMatchedId: "s1",
    })).toBe("ended");
    expect(decideRestoreScreen({
      ...base, firstSync: true, newMatchedId: "s1", dismissedEndedId: "s1",
    })).toBe("home");
  });

  it("second refresh after dismissing ended -> home, no loop", () => {
    expect(decideRestoreScreen({
      ...base, firstSync: true, session: { id: "s1", ended: true },
      dismissedEndedId: "s1",
    })).toBeNull(); // already home
  });

  it("reload during active chat restores chat", () => {
    expect(decideRestoreScreen({
      ...base, firstSync: true, session: { id: "s1", ended: false },
    })).toBe("chat");
  });

  it("reload after discussion expiry -> ended", () => {
    expect(decideRestoreScreen({
      ...base, firstSync: true, session: { id: "s1", ended: true },
      newEndedIds: ["s1"],
    })).toBe("ended");
  });

  it("live invite accept from ended screen -> new chat wins", () => {
    expect(decideRestoreScreen({
      ...base, current: "ended", session: { id: "s2", ended: false },
      newMatchedId: "s2", knownSessionId: "s1",
    })).toBe("chat");
  });

  it("live match with session record lagging -> chat recovery state", () => {
    expect(decideRestoreScreen({
      ...base, current: "matching", newMatchedId: "s2",
    })).toBe("chat");
  });

  it("session purged mid-chat -> ended with exit", () => {
    expect(decideRestoreScreen({
      ...base, current: "chat", knownSessionId: "s1",
    })).toBe("ended");
  });

  it("peer ends chat while user is in it -> ended from chat screen", () => {
    expect(decideRestoreScreen({
      ...base, current: "chat", session: { id: "s1", ended: true },
      newEndedIds: ["s1"], knownSessionId: "s1",
    })).toBe("ended");
  });

  it("does not yank user home->chat on poll during active session they left", () => {
    expect(decideRestoreScreen({
      ...base, current: "home", session: { id: "s1", ended: false },
      knownSessionId: "s1",
    })).toBeNull();
  });

  it("old ended session does not interrupt home on later polls", () => {
    expect(decideRestoreScreen({
      ...base, current: "home", session: { id: "s1", ended: true },
    })).toBeNull();
  });
});
