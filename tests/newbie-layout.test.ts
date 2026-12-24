import {describe,expect,it} from "vitest";import{readFileSync}from"node:fs";
describe("newbie-friendly layout",()=>{
 it("explains service and keeps Find visible",()=>{
  const app=readFileSync("src/components/UnknownBuddiesApp.tsx","utf8");
  const css=readFileSync("src/app/globals.css","utf8");
  expect(app).toContain("Need help?");expect(app).toContain("matches you with one buddy");
  expect(app).toContain("I need help");expect(app).toContain("I can help");
  expect(app).toContain("quick-modes");expect(app).toContain("sticky-find");expect(app).toContain('id="find-card"');
  expect(css).toContain(".sticky-btn");expect(css).toContain("order:3");expect(app).toContain("rail-roles");expect(app).toContain("role-tabs-wrap");expect(css).toContain(".role-tabs-wrap{order:2}");
  expect(css).toContain("Thinner home");expect(css).toContain("max-width:600px");expect(css).toContain(".qm-text small{display:none}");
  expect(app).not.toMatch(/stranger|adda/i);
 });
});
