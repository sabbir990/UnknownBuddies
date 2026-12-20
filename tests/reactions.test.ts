import { describe, expect, it } from "vitest";
import { isSingleEmoji, toggleReaction } from "../src/lib/reactions";

describe("single emoji validation", () => {
  it("accepts keyboard emoji incl. skin tone, ZWJ, flag, keycap", () => {
    for (const e of ["😂", "❤️", "👍🏽", "👨‍👩‍👧‍👦", "🇧🇩", "1️⃣", "🫶🏽", "🏳️‍🌈", "🔥", "🙏🏿"]) {
      expect(isSingleEmoji(e), e).toBe(true);
    }
  });
  it("rejects text, links, bare digits, multi-emoji spam", () => {
    for (const e of ["hello", "https://example.com", "1", "😂😂", "a😂", "", " ", "❤️❤️", "👍🏽👍🏽", "!", "🏽"]) {
      expect(isSingleEmoji(e), JSON.stringify(e)).toBe(false);
    }
    expect(isSingleEmoji(undefined)).toBe(false);
    expect(isSingleEmoji(42)).toBe(false);
  });
});

describe("per-buddy reaction toggle/replace", () => {
  it("both buddies react to the same message; both show", () => {
    const msg: { reactions?: Record<string, string> } = {};
    toggleReaction(msg, "u_a", "😂");
    toggleReaction(msg, "u_b", "🔥");
    expect(msg.reactions).toEqual({ u_a: "😂", u_b: "🔥" });
  });
  it("same emoji again removes mine only", () => {
    const msg = { reactions: { u_a: "😂", u_b: "🔥" } };
    toggleReaction(msg, "u_a", "😂");
    expect(msg.reactions).toEqual({ u_b: "🔥" });
  });
  it("different emoji replaces mine only", () => {
    const msg = { reactions: { u_a: "😂", u_b: "🔥" } };
    toggleReaction(msg, "u_a", "🎉");
    expect(msg.reactions).toEqual({ u_a: "🎉", u_b: "🔥" });
  });
  it("legacy single reaction is superseded by per-buddy reactions", () => {
    const msg: { reaction?: string; reactions?: Record<string, string> } = { reaction: "❤️" };
    toggleReaction(msg, "u_a", "😮");
    expect(msg.reaction).toBeUndefined();
    expect(msg.reactions).toEqual({ u_a: "😮" });
  });
});
