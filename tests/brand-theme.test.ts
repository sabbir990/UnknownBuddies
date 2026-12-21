import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";

describe("Umbrella Shelter brand (logo #17)", () => {
  it("installs the logo and palette theme as default", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    const app = readFileSync("src/components/UnknownBuddiesApp.tsx", "utf8");
    const icons = readFileSync("src/components/icons.tsx", "utf8");
    const layout = readFileSync("src/app/layout.tsx", "utf8");
    // Palette from the logo artwork.
    for (const hex of ["#fff7ed", "#ffedd5", "#fb7185", "#f97316", "#38bdf8", "#14b8a6", "#8b5cf6"]) {
      expect(css + icons).toContain(hex);
    }
    expect(app).toContain('useState("umbrella")');
    expect(app).toContain('["umbrella", "shelter", "rain"]');
    expect(icons).toContain("Umbrella Shelter");
    expect(layout).toContain("/manifest.webmanifest");
    expect(layout).toContain('themeColor: "#f97316"');
    for (const f of ["src/app/icon.svg", "src/app/apple-icon.tsx", "src/app/opengraph-image.tsx",
      "src/app/icon-192.png/route.tsx", "src/app/icon-512.png/route.tsx", "public/manifest.webmanifest"]) {
      expect(existsSync(f), f).toBe(true);
    }
    expect(readFileSync("src/app/icon.svg", "utf8")).toContain("Umbrella Shelter");
  });
});
