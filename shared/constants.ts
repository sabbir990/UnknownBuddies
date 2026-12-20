// UnknownBuddy domain constants — shared by client, API routes and tests.

export type LangPref = "bn" | "en" | "both";
export type Scope = "worldwide" | "bd-only";
export type UiLang = "en" | "bn";

export const FRIEND_UNLOCK_SECONDS = 120;

/** Friend's Discussion (friend-invite chat): fixed 30-minute lifetime from
 *  the moment the invite is accepted. Activity never extends it; at zero
 *  the chat closes for both buddies and its messages are purged, keeping
 *  the free database/Redis light. Warning shows in the final 5 minutes. */
export const FRIEND_DISCUSSION_TOPIC = "Friend's Discussion";
export const FRIEND_DISCUSSION_MS = 30 * 60_000;
export const FRIEND_DISCUSSION_WARNING_MS = 5 * 60_000;

/** Age rule (settled 2026-12-20): minimum 14+. Public surfaces (Live Board
 *  browsing, Kindness Wall posts/replies) are open to 14–17. Private 1-to-1
 *  modes, friend add/invites, skill listing/availability, incoming claim
 *  alerts and Google Meet stay 18+. Age is self-declared, session-only. */
export type AgeBand = "14-17" | "18+";
export function isAgeBand(v: unknown): v is AgeBand {
  return v === "14-17" || v === "18+";
}
/** Modes that pair two buddies privately — 18+ only. */
export const PRIVATE_MODE_IDS = [
  "help-exchange", "study-together", "skill-swap",
  "mock-interview", "newcomer-buddy", "ask-a-local",
] as const;
export function isPrivateMode(modeId: string): boolean {
  return (PRIVATE_MODE_IDS as readonly string[]).includes(modeId);
}
export function canUsePrivate(band: AgeBand | null | undefined): boolean {
  return band === "18+";
}
export function canUsePublic(band: AgeBand | null | undefined): boolean {
  return band === "14-17" || band === "18+";
}
export const MAX_MESSAGE_LENGTH = 1000;

export function languagesCompatible(a: LangPref, b: LangPref): boolean {
  return a === "both" || b === "both" || a === b;
}

/** Worldwide pairs with anyone. If either side locked to Bangladesh only,
 *  BOTH sides must be detected in Bangladesh (country code "BD"). */
export function scopesCompatible(
  aScope: Scope, aCountry: string | null,
  bScope: Scope, bCountry: string | null,
): boolean {
  if (aScope === "bd-only" || bScope === "bd-only") {
    return aCountry === "BD" && bCountry === "BD";
  }
  return true;
}

// ---------------------------------------------------------------- modes
export type ModePhase = "launch" | "next" | "later";
export interface ModeDef {
  id: string;
  emoji: string;
  en: string;
  bn: string;
  phase: ModePhase;
  /** Complementary role pair. A request in role A only matches role B. */
  roles: [{ id: string; en: string; bn: string }, { id: string; en: string; bn: string }];
  /** Preset topics/skills for this mode. */
  topics: string[];
  taglineEn: string;
  taglineBn: string;
}

export const MODES: ModeDef[] = [
  {
    id: "help-exchange", emoji: "🆘", en: "Help Exchange", bn: "সাহায্য বিনিময়", phase: "launch",
    roles: [
      { id: "seeker", en: "I need help", bn: "আমার সাহায্য দরকার" },
      { id: "helper", en: "I can help", bn: "আমি সাহায্য করতে পারি" },
    ],
    topics: ["Programming", "Math", "English", "Career advice", "Study tips", "Tech support", "Design", "Business"],
    taglineEn: "Ask for help, or offer yours — one buddy at a time.",
    taglineBn: "সাহায্য চান, অথবা সাহায্য করুন — একবারে একজন বন্ধুর সাথে।",
  },
  {
    id: "study-together", emoji: "📚", en: "Study Together", bn: "একসাথে পড়াশোনা", phase: "launch",
    roles: [
      { id: "focus", en: "I want focus company", bn: "মনোযোগের সঙ্গী চাই" },
      { id: "partner", en: "I'll study alongside", bn: "আমি পাশে পড়ব" },
    ],
    topics: ["SSC/HSC", "University", "BCS/Job prep", "Programming", "English", "Math", "Science", "Language learning"],
    taglineEn: "Silent focus, shared timer, accountability buddy.",
    taglineBn: "নীরব মনোযোগ, ভাগ করা টাইমার, দায়িত্বের সঙ্গী।",
  },
  {
    id: "skill-swap", emoji: "🔁", en: "Skill Swap", bn: "দক্ষতা বিনিময়", phase: "next",
    roles: [
      { id: "learner", en: "I want to learn", bn: "আমি শিখতে চাই" },
      { id: "teacher", en: "I can teach", bn: "আমি শেখাতে পারি" },
    ],
    topics: ["Programming", "Guitar", "Drawing", "Cooking", "Photography", "English speaking", "Excel", "Video editing"],
    taglineEn: "Teach what you know, learn what you don't.",
    taglineBn: "যা জানেন শেখান, যা জানেন না শিখুন।",
  },
  {
    id: "mock-interview", emoji: "🎤", en: "Mock Interview", bn: "মক ইন্টারভিউ", phase: "next",
    roles: [
      { id: "candidate", en: "Interview me", bn: "আমার ইন্টারভিউ নিন" },
      { id: "interviewer", en: "I'll interview", bn: "আমি ইন্টারভিউ নেব" },
    ],
    topics: ["Software job", "Bank job", "BCS viva", "University admission", "English interview", "Sales", "Freelancing", "General HR"],
    taglineEn: "Practice with a buddy before the real panel.",
    taglineBn: "আসল প্যানেলের আগে একজন বন্ধুর সাথে অনুশীলন করুন।",
  },
  {
    id: "newcomer-buddy", emoji: "🧭", en: "Newcomer Buddy", bn: "নতুনদের বন্ধু", phase: "later",
    roles: [
      { id: "newcomer", en: "I'm new here", bn: "আমি এখানে নতুন" },
      { id: "guide", en: "I know this place", bn: "আমি এই জায়গা চিনি" },
    ],
    topics: ["New in Dhaka", "New at university", "New job", "Moving abroad", "First freelancing", "New city"],
    taglineEn: "New place, new job, new chapter — talk to someone who gets it.",
    taglineBn: "নতুন জায়গা, নতুন চাকরি — যিনি বোঝেন তার সাথে কথা বলুন।",
  },
  {
    id: "ask-a-local", emoji: "📍", en: "Ask a Local", bn: "স্থানীয়কে জিজ্ঞাসা", phase: "later",
    roles: [
      { id: "asker", en: "I have a question", bn: "আমার প্রশ্ন আছে" },
      { id: "local", en: "I'm a local", bn: "আমি স্থানীয়" },
    ],
    topics: ["Dhaka", "Chattogram", "Khulna", "Sylhet", "Rajshahi", "Travel tips", "Food places", "Transport"],
    taglineEn: "Real answers from people who actually live there.",
    taglineBn: "যারা সত্যিই সেখানে থাকেন, তাদের কাছ থেকে আসল উত্তর।",
  },
  {
    id: "kindness-wall", emoji: "💛", en: "Kindness Wall", bn: "দয়ার দেয়াল", phase: "later",
    roles: [
      { id: "poster", en: "Share a kind note", bn: "দয়ার বার্তা লিখুন" },
      { id: "reader", en: "Read & reply", bn: "পড়ুন ও উত্তর দিন" },
    ],
    topics: ["Encouragement", "Gratitude", "Hard day", "Small wins"],
    taglineEn: "Anonymous kind notes and supportive replies. No matching — just warmth.",
    taglineBn: "অজ্ঞাত দয়ার বার্তা ও সহায়ক উত্তর। ম্যাচিং নয় — শুধু উষ্ণতা।",
  },
];

export type ModeId = (typeof MODES)[number]["id"];
export function modeById(id: string): ModeDef | undefined {
  return MODES.find((m) => m.id === id);
}
export function isModeId(v: unknown): v is ModeId {
  return typeof v === "string" && MODES.some((m) => m.id === v);
}
/** The complementary role id within a mode, or null if role is invalid. */
export function complementaryRole(modeId: string, roleId: string): string | null {
  const mode = modeById(modeId);
  if (!mode) return null;
  if (mode.roles[0].id === roleId) return mode.roles[1].id;
  if (mode.roles[1].id === roleId) return mode.roles[0].id;
  return null;
}

/** All preset skills across modes (deduped) for the My Skills picker. */
export const PRESET_SKILLS: string[] = Array.from(
  new Set(MODES.flatMap((m) => m.topics)),
).sort();

export function normalizeTopic(topic: string): string {
  return topic.trim().replace(/\s+/g, " ").toLowerCase();
}
