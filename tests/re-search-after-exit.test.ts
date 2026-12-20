import { describe, expect, it } from "vitest";
import { handleApi } from "../src/lib/api";
import { decideRestoreScreen, type RestoreInput } from "../src/lib/restore";

function req(path: string, body?: unknown, token?: string, method?: string): Request {
  return new Request(`http://localhost/api/${path}`, {
    method: method || (body === undefined ? "GET" : "POST"),
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function makeIdentity() {
  const res = await handleApi(
    req("identity", { ageBand: "18+", rulesConfirmed: true }), ["identity"],
  );
  expect(res.status).toBe(200);
  return res.json() as Promise<{ id: string; token: string; code: string }>;
}

async function search(u: { token: string }, role: string, topic: string) {
  const res = await handleApi(
    req("requests", { mode: "help-exchange", role, topic, lang: "both", scope: "worldwide" }, u.token),
    ["requests"],
  );
  expect(res.status).toBe(200);
  return res.json();
}

async function sync(u: { token: string }) {
  const res = await handleApi(req("sync", undefined, u.token), ["sync"]);
  expect(res.status).toBe(200);
  return res.json();
}

const base: RestoreInput = {
  firstSync: false, current: "ended", session: { id: "s1", ended: true },
  newMatchedId: null, newEndedIds: [], dismissedEndedId: "s1",
  knownSessionId: null, hasOpenRequest: true,
};

describe("re-search after exit (queue screen yanked away regression)", () => {
  it("restore: open request + old ended session keeps the queue screen", () => {
    expect(decideRestoreScreen(base)).toBe("matching");
    expect(decideRestoreScreen({ ...base, current: "matching" })).toBe("matching");
    // Even when the ended session was never dismissed.
    expect(decideRestoreScreen({ ...base, dismissedEndedId: null })).toBe("matching");
    // Reload while queued after a previous chat.
    expect(decideRestoreScreen({ ...base, firstSync: true, current: "home" })).toBe("matching");
  });

  it("restore: deliberate home browsing while queued is not yanked", () => {
    expect(decideRestoreScreen({ ...base, current: "home" })).toBeNull();
  });

  it("restore: a fresh match still wins over the queue", () => {
    expect(decideRestoreScreen({
      ...base, current: "matching", session: { id: "s2", ended: false },
      newMatchedId: "s2", hasOpenRequest: false,
    })).toBe("chat");
  });

  it("exact user sequence: exit -> re-search queues visibly, seeker+seeker never match, helper still matches", async () => {
    const topic = `ReSearch${Date.now()}`;
    const a = await makeIdentity();
    const b = await makeIdentity();

    // A seeks, B helps -> chat.
    const a1 = await search(a, "seeker", topic);
    expect(a1.matched).toBe(false);
    const b1 = await search(b, "helper", topic);
    expect(b1.matched).toBe(true);

    // A exits, then clicks the same search again: fresh queue, and sync
    // must NOT report the dead session next to the open request.
    const end = await handleApi(
      req(`sessions/${b1.sessionId}/end`, {}, a.token),
      ["sessions", b1.sessionId, "end"],
    );
    expect(end.status).toBe(200);
    const a2 = await search(a, "seeker", topic);
    expect(a2.matched).toBe(false);
    expect(a2.requestId).toBeTruthy();
    expect(a2.requestId).not.toBe(a1.requestId);
    const aSync = await sync(a);
    expect(aSync.myRequest?.id).toBe(a2.requestId);
    expect(aSync.session).toBeNull();

    // B searches as seeker too: same role must NOT match A.
    const b2 = await search(b, "seeker", topic);
    expect(b2.matched).toBe(false);
    const aSync2 = await sync(a);
    expect(aSync2.myRequest?.id).toBe(a2.requestId);
    expect(aSync2.session).toBeNull();

    // B cancels and searches as helper: complementary match still works,
    // and only then does A leave the queue into chat.
    await handleApi(req(`requests/${b2.requestId}`, undefined, b.token, "DELETE"),
      ["requests", b2.requestId]);
    const b3 = await search(b, "helper", topic);
    expect(b3.matched).toBe(true);
    const aSync3 = await sync(a);
    expect(aSync3.session?.id).toBe(b3.sessionId);
    expect(aSync3.session?.ended).toBe(false);
    expect(aSync3.myRequest).toBeNull();

    // Repeat cycle: exit again, re-search again, queue again.
    await handleApi(req(`sessions/${b3.sessionId}/end`, {}, a.token),
      ["sessions", b3.sessionId, "end"]);
    const a3 = await search(a, "seeker", topic);
    expect(a3.matched).toBe(false);
    const aSync4 = await sync(a);
    expect(aSync4.myRequest?.id).toBe(a3.requestId);
    expect(aSync4.session).toBeNull();
    await handleApi(req(`requests/${a3.requestId}`, undefined, a.token, "DELETE"),
      ["requests", a3.requestId]);
  });
});
