import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("UI icons", () => {
  it("chrome uses react-icons, emoji only as content", () => {
    const app = readFileSync("src/components/UnknownBuddiesApp.tsx", "utf8");
    const constants = readFileSync("shared/constants.ts", "utf8");
    expect(app).toContain('from "@/components/icons"');
    expect(app).toContain("<ModeIcon");
    expect(constants).not.toMatch(/emoji:/);
    // No mode-emoji rendering left; sticker/reaction emoji are content.
    expect(app).not.toMatch(/(modeDef|m)\.emoji/);
    const pkg = JSON.parse(readFileSync("package.json", "utf8"));
    expect(pkg.dependencies["react-icons"]).toBeTruthy();
  });
});
