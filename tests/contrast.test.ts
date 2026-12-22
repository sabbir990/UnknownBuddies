import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";

// Contrast guard (user report 2026-12-21: dark gray text on dark blue).
// The tray, notice card and modal footer used to hardcode dark-navy
// backgrounds in every theme, so the light Umbrella theme put slate text
// on navy (~1.7:1). Surfaces must stay theme-aware and the core text
// variables must keep WCAG AA contrast in all three themes.
const css = readFileSync("src/app/globals.css", "utf8");

function lum(hex: string): number {
  const h = hex.replace("#", "");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const f = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
function ratio(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
function themeVars(theme: string): Record<string, string> {
  const block = css.match(new RegExp(`data-theme="${theme}"\\] \\{([^}]*)\\}`))?.[1] ?? "";
  const vars: Record<string, string> = {};
  for (const m of block.matchAll(/(--[\w-]+):\s*(#[0-9a-fA-F]{6})/g)) vars[m[1]] = m[2];
  return vars;
}

describe("color contrast", () => {
  it("has no hardcoded dark-navy surfaces left", () => {
    for (const bad of ["#2a2358", "#151532", "rgba(10,10,30", "rgba(17,17,41", "#a5f3fc"]) {
      expect(css, bad).not.toContain(bad);
    }
    // Tray / notice / modal footer follow the theme like modals do.
    expect(css).toMatch(/\.tray \{[^}]*var\(--modal1\)/);
    expect(css).toMatch(/\.notice-card \{[^}]*var\(--modal1\)/);
    expect(css).toMatch(/\.modal-footer \{[^}]*var\(--modal2\)/);
  });

  it("keeps AA text contrast in umbrella, shelter and rain", () => {
    for (const theme of ["umbrella", "shelter", "rain"]) {
      const v = themeVars(theme);
      for (const fg of ["--text", "--muted", "--faint"]) {
        for (const bg of ["--bg", "--modal1"]) {
          expect(ratio(v[fg], v[bg]), `${theme} ${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5);
        }
      }
      for (const fg of ["--good-text", "--warn-text", "--sky-text", "--violet-text", "--rose-text"]) {
        expect(ratio(v[fg], v["--bg"]), `${theme} ${fg} on --bg`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("keeps the seen/sent receipt bright, not gloomy faint", () => {
    // User report 2026-12-22: seen text too gloomy to read. It must use
    // the bright sky text colour (AA-checked above) and bold weight.
    expect(css).toMatch(/\.seen \{[^}]*font-weight: 700;[^}]*color: var\(--sky-text\)/);
    expect(css).not.toMatch(/\.seen \{[^}]*var\(--faint\)/);
  });

  it("keeps white button labels readable on the primary gradient", () => {
    const stops = css.match(/--grad: linear-gradient\(120deg, (#[0-9a-f]{6}), (#[0-9a-f]{6}) 58%, (#[0-9a-f]{6})\)/);
    expect(stops).not.toBeNull();
    for (const stop of stops!.slice(1)) {
      expect(ratio("#ffffff", stop), `white on ${stop}`).toBeGreaterThanOrEqual(4.5);
    }
  });
});
