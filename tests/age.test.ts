import { describe, expect, it } from "vitest";
import {
  MODES, PRIVATE_MODE_IDS, canUsePrivate, canUsePublic, isAgeBand, isPrivateMode,
} from "../shared/constants";
import { handleApi } from "../src/lib/api";

describe("age rule: 14+ public, 18+ private", () => {
  it("all six 1-to-1 modes are private; Kindness Wall is public", () => {
    expect([...PRIVATE_MODE_IDS]).toEqual([
      "help-exchange", "study-together", "skill-swap",
      "mock-interview", "newcomer-buddy", "ask-a-local",
    ]);
    for (const m of MODES) {
      expect(isPrivateMode(m.id)).toBe(m.id !== "kindness-wall");
    }
  });
  it("14–17 can use public surfaces but not private ones", () => {
    expect(canUsePublic("14-17")).toBe(true);
    expect(canUsePrivate("14-17")).toBe(false);
    expect(canUsePublic("18+")).toBe(true);
    expect(canUsePrivate("18+")).toBe(true);
    expect(canUsePublic(null)).toBe(false);
    expect(canUsePrivate(null)).toBe(false);
    expect(isAgeBand("14-17")).toBe(true);
    expect(isAgeBand("13")).toBe(false);
  });
});

function req(path: string, body?: unknown, token?: string): Request {
  return new Request(`http://localhost/api/${path}`, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function makeIdentity(ageBand: string) {
  const res = await handleApi(
    req("identity", { ageBand, rulesConfirmed: true }), ["identity"],
  );
  expect(res.status).toBe(200);
  return res.json() as Promise<{ id: string; token: string; code: string; ageBand: string }>;
}

describe("age rule enforced in the API", () => {
  it("identity requires an age band (14+) and the kindness rules", async () => {
    const noAge = await handleApi(req("identity", { rulesConfirmed: true }), ["identity"]);
    expect(noAge.status).toBe(403);
    const noRules = await handleApi(req("identity", { ageBand: "18+" }), ["identity"]);
    expect(noRules.status).toBe(403);
  });

  it("14–17: wall post works, private request/claim/friends are blocked", async () => {
    const teen = await makeIdentity("14-17");
    expect(teen.ageBand).toBe("14-17");

    const wall = await handleApi(
      req("wall", { text: "You are doing great today." }, teen.token), ["wall"],
    );
    expect(wall.status).toBe(200);

    const request = await handleApi(
      req("requests", {
        mode: "help-exchange", role: "seeker", topic: "Programming",
        lang: "both", scope: "worldwide", message: "help",
      }, teen.token),
      ["requests"],
    );
    expect(request.status).toBe(403);
    expect((await request.json()).code).toBe("AGE_18_REQUIRED");

    const claim = await handleApi(
      req("requests/req_x/claim", { lang: "both", scope: "worldwide" }, teen.token),
      ["requests", "req_x", "claim"],
    );
    expect(claim.status).toBe(403);

    const invite = await handleApi(
      req("friends/invite", { friendId: "u_someone" }, teen.token),
      ["friends", "invite"],
    );
    expect(invite.status).toBe(403);

    const friends = await handleApi(req("friends", undefined, teen.token), ["friends"]);
    expect((await friends.json()).friends).toEqual([]);
  });

  it("14–17 presence is never listed as an available helper", async () => {
    const teen = await makeIdentity("14-17");
    const res = await handleApi(
      req("presence", { skills: ["TeenSkillXYZ"], available: true }, teen.token),
      ["presence"],
    );
    const data = await res.json();
    expect(data.board.some((b: { skill: string }) => b.skill === "TeenSkillXYZ")).toBe(false);
  });

  it("18+ can create a private request; downgrading to 14–17 locks it again", async () => {
    const adult = await makeIdentity("18+");
    const request = await handleApi(
      req("requests", {
        mode: "help-exchange", role: "seeker", topic: "AgeTestTopic",
        lang: "both", scope: "worldwide", message: "help",
      }, adult.token),
      ["requests"],
    );
    expect(request.status).toBe(200);

    const downgrade = await handleApi(
      req("age", { ageBand: "14-17", rulesConfirmed: true }, adult.token), ["age"],
    );
    expect(downgrade.status).toBe(200);
    const after = await handleApi(
      req("requests", {
        mode: "help-exchange", role: "seeker", topic: "AgeTestTopic",
        lang: "both", scope: "worldwide", message: "help",
      }, adult.token),
      ["requests"],
    );
    expect(after.status).toBe(403);
  });
});
