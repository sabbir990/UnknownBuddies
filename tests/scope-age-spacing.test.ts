import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

describe("Bangladesh-only + age breathing room", () => {
  it("keeps generous spacing around scope and age controls", () => {
    const css = readFileSync("src/app/globals.css", "utf8");
    // Ready card: scope card and age bar no longer touch each other.
    expect(css).toContain(".confirm-card.scope {");
    expect(css).toContain("margin-top: 20px; padding: 17px 19px; min-height: 62px");
    expect(css).toContain("margin-top: 16px; min-height: 62px;");
    expect(css).toContain("padding: 15px 18px");
    expect(css).toContain(".age-status .ghost-btn.small { min-height: 44px");
    // Age modal breathes too.
    expect(css).toContain(".modal.age-gate { gap: 16px; padding-bottom: 22px; }");
    expect(css).toContain(".age-choices { display: grid; grid-template-columns: 1fr 1fr; gap: 13px; }");
    // Small-screen overrides live late in the file so they win.
    const late = css.lastIndexOf("Bangladesh-only + age breathing room, small screens");
    expect(late).toBeGreaterThan(css.indexOf(".age-status {"));
    expect(css.slice(late)).toContain("min-height: 60px");
  });
});
