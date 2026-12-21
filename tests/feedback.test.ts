import { describe, expect, it, vi } from "vitest";
import {
  buildRelayPayload, feedbackRecipient, sendFeedbackEmail, validateFeedback,
} from "@/lib/feedback";
import { handleApi } from "@/lib/api";

const valid = {
  category: "bug", message: "The tray will not close on my phone.",
  replyEmail: "buddy@example.com", name: "Test Buddy", context: "screen=chat lang=en",
};

describe("feedback validation", () => {
  it("accepts a complete submission", () => {
    const r = validateFeedback(valid);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.category).toBe("bug");
      expect(r.value.replyEmail).toBe("buddy@example.com");
    }
  });

  it("reply email and name are optional", () => {
    const r = validateFeedback({ category: "stuck", message: "I cannot find my friend." });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.replyEmail).toBeNull();
      expect(r.value.name).toBeNull();
    }
  });

  it("rejects bad category, short message, bad email", () => {
    expect(validateFeedback({ category: "spam", message: "hello there" }).ok).toBe(false);
    expect(validateFeedback({ category: "bug", message: "hi" }).ok).toBe(false);
    expect(validateFeedback({ category: "bug", message: "hello there", replyEmail: "nope" }).ok).toBe(false);
  });

  it("caps message length", () => {
    const r = validateFeedback({ category: "suggestion", message: "x".repeat(5000) });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.message.length).toBe(2000);
  });

  it("flags the honeypot as a bot", () => {
    const r = validateFeedback({ ...valid, website: "http://spam.example" });
    expect(r.ok).toBe(false);
    if (!r.ok && "honeypot" in r) expect(r.honeypot).toBe(true);
    else throw new Error("expected honeypot result");
  });
});

describe("feedback email relay", () => {
  it("defaults to the owner mother email", () => {
    delete process.env.FEEDBACK_EMAIL;
    expect(feedbackRecipient()).toBe("unknownbuddies.parent@gmail.com");
  });

  it("payload carries category, message, reply-to, buddy code, context", () => {
    const payload = buildRelayPayload({
      category: "question", message: "How do friends work?",
      replyEmail: "a@b.com", name: null, context: "screen=home lang=bn theme=umbrella",
      id: "fb_test", buddyCode: "river-123", at: 0,
    });
    expect(payload._subject).toContain("UnknownBuddy");
    expect(payload._replyto).toBe("a@b.com");
    expect(payload.Message).toBe("How do friends work?");
    expect(payload["Buddy code"]).toBe("river-123");
    expect(payload.Context).toContain("lang=bn");
  });

  it("posts to FormSubmit AJAX for the recipient (mocked)", async () => {
    const fetchFn = vi.fn(async () => new Response('{"success":"true"}', { status: 200 }));
    const r = await sendFeedbackEmail(
      { ...valid, category: "bug", id: "fb_1", buddyCode: null, at: Date.now() },
      fetchFn as unknown as typeof fetch,
    );
    expect(r.ok).toBe(true);
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://formsubmit.co/ajax/unknownbuddies.parent%40gmail.com");
    expect(JSON.parse(String(init.body)).Message).toBe(valid.message);
  });

  it("relay failure is reported, never thrown", async () => {
    const fetchFn = vi.fn(async () => { throw new Error("network down"); });
    const r = await sendFeedbackEmail(
      { ...valid, category: "bug", id: "fb_2", buddyCode: null, at: Date.now() },
      fetchFn as unknown as typeof fetch,
    );
    expect(r.ok).toBe(false);
    expect(r.detail).toContain("network down");
  });
});

describe("feedback API", () => {
  const post = (body: unknown, ip: string) => handleApi(new Request("http://x/api/feedback", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-forwarded-for": ip },
    body: JSON.stringify(body),
  }), ["feedback"]);

  it("stores a submission without identity and admin can read it", async () => {
    process.env.ADMIN_SECRET = "test-secret";
    // Relay would hit the network; stub global fetch for this test.
    const realFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => new Response("{}", { status: 200 })) as typeof fetch;
    try {
      const res = await post({ ...valid, message: "QA stored feedback check" }, "10.0.0.1");
      expect(res.status).toBe(200);
      const admin = await handleApi(new Request("http://x/api/admin/feedback", {
        headers: { "x-admin-secret": "test-secret" },
      }), ["admin", "feedback"]);
      expect(admin.status).toBe(200);
      const data = await admin.json();
      expect(data.feedback.some((f: { message: string }) =>
        f.message === "QA stored feedback check")).toBe(true);
    } finally {
      globalThis.fetch = realFetch;
    }
  });

  it("admin feedback requires the secret", async () => {
    const res = await handleApi(new Request("http://x/api/admin/feedback"), ["admin", "feedback"]);
    expect(res.status).toBe(401);
  });

  it("honeypot submissions pretend success and store nothing", async () => {
    const res = await post({ ...valid, website: "spam", message: "bot message here" }, "10.0.0.2");
    expect(res.status).toBe(200);
    process.env.ADMIN_SECRET = "test-secret";
    const admin = await handleApi(new Request("http://x/api/admin/feedback", {
      headers: { "x-admin-secret": "test-secret" },
    }), ["admin", "feedback"]);
    const data = await admin.json();
    expect(data.feedback.some((f: { message: string }) => f.message === "bot message here")).toBe(false);
  });

  it("rate-limits repeated submissions from one IP", async () => {
    const realFetch = globalThis.fetch;
    globalThis.fetch = vi.fn(async () => new Response("{}", { status: 200 })) as typeof fetch;
    try {
      let last = 0;
      for (let i = 0; i < 7; i++) {
        last = (await post({ category: "suggestion", message: `idea number ${i}` }, "10.9.9.9")).status;
      }
      expect(last).toBe(429);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});
