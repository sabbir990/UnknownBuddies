import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ADS_ENABLED } from "../src/lib/ads";

describe("sample ads", () => {
  it("are disabled and gated out of rendering", () => {
    expect(ADS_ENABLED).toBe(false);
    const app = readFileSync("src/components/UnknownBuddiesApp.tsx", "utf8");
    expect(app.match(/\{ADS_ENABLED && \(/g)).toHaveLength(2);
    expect(app).toContain('ADS_ENABLED ? "ads-on" : "ads-off"');
  });
});
