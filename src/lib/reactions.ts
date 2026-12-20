/** Message reactions: any single emoji from the device keyboard, one per
 *  buddy per message. Tapping the same emoji again removes mine; choosing
 *  a different one replaces mine. Both buddies' reactions show together. */

export interface ReactableMessage {
  reaction?: string; // legacy single reaction (pre per-buddy reactions)
  reactions?: Record<string, string>;
}

/** True only for exactly one emoji grapheme cluster: 😂, ❤️, 👍🏽,
 *  👨‍👩‍👧‍👦 (ZWJ), 🇧🇩 (flag), 1️⃣ (keycap). Rejects text, links,
 *  digits/letters alone, and multi-emoji spam. */
export function isSingleEmoji(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const s = value.trim();
  if (!s || s.length > 32 || s !== value) return false;
  // No letters, URL punctuation, or whitespace inside a reaction.
  if (/[\sA-Za-z]/.test(s)) return false;
  let graphemes: string[];
  try {
    graphemes = [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(s)]
      .map((part) => part.segment);
  } catch {
    graphemes = [...s];
  }
  if (graphemes.length !== 1) return false;
  // Keycap sequences: digit / # / * + variation selector + combining keycap.
  if (/^[0-9#*]️⃣$/.test(s)) return true;
  // Flags are regional-indicator pairs (not Extended_Pictographic).
  if (/^\p{Regional_Indicator}{2}$/u.test(s)) return true;
  // Everything else must contain a pictographic emoji base; this rejects
  // bare digits, punctuation, and stray modifiers/ZWJ on their own.
  if (!/\p{Extended_Pictographic}/u.test(s)) return false;
  // Only emoji building blocks may appear: pictographs, skin-tone/hair
  // modifiers, ZWJ, variation selector, combining enclosing keycap.
  return /^[\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}\u{1F9B0}-\u{1F9B3}‍️⃣]+$/u.test(s);
}

/** Toggle/replace one buddy's reaction. Returns the new reactions map. */
export function toggleReaction(
  msg: ReactableMessage, userId: string, emoji: string,
): Record<string, string> {
  const reactions = { ...(msg.reactions || {}) };
  if (reactions[userId] === emoji) delete reactions[userId];
  else reactions[userId] = emoji;
  msg.reactions = reactions;
  // Legacy single reaction is superseded once per-buddy reactions exist.
  if (Object.keys(reactions).length) delete msg.reaction;
  return reactions;
}
