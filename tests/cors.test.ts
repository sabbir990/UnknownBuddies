import { describe, expect, it } from "vitest";
import { corsHeaders, withCors } from "@/lib/cors";

const req = (origin?: string) =>
  new Request("https://unknownbuddies.vercel.app/api/public", {
    headers: origin ? { origin } : {},
  });

describe("CORS for Firebase Hosting front-end", () => {
  it("allows unknownbuddies.web.app and firebaseapp.com", () => {
    expect(corsHeaders(req("https://unknownbuddies.web.app"))["Access-Control-Allow-Origin"])
      .toBe("https://unknownbuddies.web.app");
    expect(corsHeaders(req("https://unknownbuddies.firebaseapp.com"))["Access-Control-Allow-Origin"])
      .toBe("https://unknownbuddies.firebaseapp.com");
  });
  it("rejects other origins and same-origin requests", () => {
    expect(corsHeaders(req("https://evil.example"))).toEqual({});
    expect(corsHeaders(req())).toEqual({});
  });
  it("stamps headers onto API responses", async () => {
    const res = withCors(req("https://unknownbuddies.web.app"), Response.json({ ok: true }));
    expect(res.headers.get("access-control-allow-origin")).toBe("https://unknownbuddies.web.app");
    expect(await res.json()).toEqual({ ok: true });
  });
});
