"use client";

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  MODES, PRESET_SKILLS, canUsePrivate, isPrivateMode, modeById, normalizeTopic,
  type AgeBand, type LangPref, type UiLang,
} from "@shared/constants";
import { BANGLA_GIFS, EMOJIS, ICEBREAKERS, STICKERS } from "@shared/content";
import { filterPersonalInfo } from "@shared/filter";
import {
  IdentityCreator, SESSION_START_ERROR, withStaleIdentityRetry,
} from "@/lib/identity-client";
import type { EmojiGroup } from "@shared/emoji-data";
import { decideRestoreScreen } from "@/lib/restore";
import { ADS_ENABLED } from "@/lib/ads";
import { BrandMark, Icon, ModeIcon } from "@/components/icons";


const Spinner = () => <Icon name="loader" size={16} anim="spin" />;
import {
  deriveSyncActivity, heartbeatIntervalMs, jitteredIntervalMs, syncIntervalMs,
} from "@/lib/polling";

// On Firebase Hosting (unknownbuddies.web.app) the static front-end calls
// the API on Vercel cross-origin; on Vercel itself API_BASE is empty.
const API_BASE = (process.env.NEXT_PUBLIC_API_BASE || "").replace(/\/$/, "");
const apiUrl = (path: string) => `${API_BASE}${path}`;

const QUICK_REACTIONS = ["❤️", "😂", "😮", "😢", "😡", "👍", "👎", "🔥", "🎉", "🙏"];

type Screen = "home" | "matching" | "chat" | "ended" | "wall";
type Modal = "board" | "skills" | "mode" | "friends" | null;
type Tray = "emoji" | "gif" | "sticker" | null;

interface Identity { id: string; token: string; code: string; ageBand?: AgeBand }
interface BoardSkill {
  skill: string; online: number; waiting: number; listed?: number; modes: string[];
  /** Listed buddies who are already my friends: direct Invite, no
   *  friend-request option (we are already friends). */
  friends?: { friendId: string; code: string }[];
}
interface MatchingInfo {
  id?: string;
  mode: string; role: string; topic: string; neededRole: string | null;
  matchingOnline: number; matchingCodes: string[];
  notified: number; notifiedCodes: string[];
  hint?: "self" | "not-available" | "none" | null;
}
interface ChatMsg {
  id: string; sessionId: string; from: string; kind: string; text: string; at: number;
  reaction?: string; reactions?: Record<string, string>;
}
interface SessionView {
  id: string; mode: string; topic: string; peerId: string; peerCode: string;
  ended: boolean; endedByMe: boolean; activeMs: number; friendUnlockSeconds: number;
  friendState: string; peerTyping: boolean; peerSeenAt: number;
  meetLink?: string | null; peerOnline?: boolean;
  endReason?: string | null; friendChat?: boolean;
  expiresAt?: number | null; remainingMs?: number | null; warning?: boolean;
}
interface Friend {
  friendId: string; friendCode: string; nickname: string | null;
  metMode: string; metTopic: string; online: boolean;
}
interface Notice {
  requestId: string; mode: string; topic: string; message: string;
  fromCode: string; neededRole: string; expiresAt: number;
}
interface WallPost {
  id: string; authorCode: string; text: string; at: number;
  replies: { id: string; authorCode: string; text: string; at: number }[];
}

const STR = {
  en: {
    online: "other buddies online", listed: "You're listed", tagline: "Buddies helping buddies — anonymously.",
    asHelper: "As a Helper", asSeeker: "As a Seeker",
    liveBoard: "Live Board", mySkills: "My Skills", mode: "Mode", myFriends: "My Friends",
    findBuddy: "Find my buddy", searching: "Looking for your buddy…", cancel: "Cancel",
    age: "I agree: be kind, stay anonymous, no personal details.",
    ageTitle: "How old are you?",
    age14: "I'm 14–17", age18: "I'm 18+",
    ageNote: "Minimum age is 14+. Public modes are open from 14+; private 1-to-1 chat is 18+.",
    lockedTitle: "Private 1-to-1 is 18+",
    lockedBody: "Private chat, friend-adding, skill listing and video calls are for adults. The Kindness Wall is public — everyone can see posts and replies — and it is open from 14+.",
    wallInstead: "Post publicly on the Kindness Wall instead",
    continueBtn: "Continue",
    ageAdult: "18+ confirmed · private 1-to-1 open",
    ageTeen: "14–17 · public modes open · private 1-to-1 is 18+",
    ageUnknown: "14+ public · 18+ private 1-to-1",
    changeAge: "Change",
    privateBadge: "18+ · 1-to-1",
    publicBadge: "14+ · public",
    bdOnly: "Bangladesh only", worldwide: "Worldwide",
    available: "Available to help", send: "Send", close: "Close",
    waiting: "waiting", helpersOnline: "other helpers online",
    illHelp: "I'll help", dismiss: "Not now",
    thankYouTitle: "Someone is already helping them",
    thankYouBody: "Thank you for your interest, buddy! Your kindness was noticed.",
    meet: "Video", createMeet: "Send video link", meetCreating: "Creating your video room…", meetSetup: "Video is being set up — please try again soon.",
    meetShared: "One shared video link for this chat — you both join the same room, no waiting for admission.",
    meetStep: "Tap the button — one video room is created for this chat and a Join card is sent to your buddy. You both join the same room immediately.",
    meetWarn: "Joining opens a video room where your buddy can see and hear you. Only join if you're comfortable.",
    sendLink: "Send video link",
    joinMeet: "Join video call", copyLink: "Copy link", copied: "Copied!",
    meetInvite: "Shared video room — same room for both of you, no waiting for admission",
    report: "Report", block: "Block", end: "End", next: "Next buddy",
    placeholder: "Message your buddy…", typing: "Buddy is typing…",
    addFriend: "Add as friend", friendIn: "Friend unlocks in", friendReady: "Add friend ready",
    friendPrompt: "You've chatted for 2 minutes — add each other as friends?",
    waitingAccept: "Waiting for them to accept…", friendAdded: "Friend added",
    ended: "Chat ended", again: "Find another buddy", home: "Back home",
    opener: "Opener", sampleAd: "Sample ad",
    boardHint: "Tap a skill to send a request to matching buddies online now.",
    awaiting: "awaiting", listedNotAvail: "listed, Available off",
    boardCountHint: "Counts are other buddies — you are never counted. Windows in the same Chrome profile share one identity, so they count as one buddy; use incognito or a different browser for a separate buddy.",
    skillsHint: "List what you can help with. When someone needs it, you'll get a notification here.",
    customSkill: "Add your own skill…", add: "Add",
    noFriends: "No friends yet. Chat for 2 minutes and add someone you click with.",
    invite: "Invite", remove: "Remove", nickname: "Private nickname",
    wallTitle: "Kindness Wall", wallPlaceholder: "Write a kind note…",
    reply: "Reply", replyPlaceholder: "Supportive reply…", post: "Post",
    requestNote: "One line for your buddy (optional)",
    strictNote: "Strict matching: same mode + same topic + complementary role. No random fallback.",
    launch: "Launch", nextPhase: "Next", later: "Later",
    needsHelp: "needs help with", inMode: "in",
    inviteFrom: "invited you to a Friend's Discussion", accept: "Accept",
    friendDiscussion: "Friend's Discussion", discussionLeft: "left",
    discussionWarning: "5 minutes left — this discussion will close soon. Open a new conversation to continue.",
    discussionEndedTitle: "This Friend's Discussion has ended",
    discussionEndedBody: "Invite your friend again to open a new conversation.",
    reconnecting: "Reconnecting to your chat…",
    chatGone: "This chat is no longer available.",
    inviteAgain: "Invite your friend again",
    inviteSent: "Invite sent", inviting: "Inviting…", invitationSent: "Invitation sent", buddyOffline: "Buddy is offline right now.",
    friendBadge: "Friend", inviteExpired: "That invitation is no longer available. Ask your friend to invite you again.", invitationQueued: "Invitation sent — your buddy will see it when they open UnknownBuddy.",
    buddyOfflineBanner: "Buddy is offline — your messages will be here when they return",
    offlineWord: "offline", endDiscussion: "End discussion",
    searchSkills: "Search skills…", searchGifs: "Search GIFs…",
    done: "Done", findingNow: "buddies finding now",
    lookingFor: "Looking for", matchingOnline: "other matching buddies online",
    notifiedBuddies: "Notified", noMatchingYet: "No matching buddy online right now. Your request stays open — when a matching buddy comes online, they'll be notified.",
    hintSelf: "The only listed buddy for this topic is you — both windows share one identity, and you can't notify yourself. Test with a different browser/incognito window for the other buddy.",
    hintNotAvailable: "A buddy listed this skill but their Available toggle is off, so they weren't notified. Your request stays open — they'll be notified when they turn Available on.",
    listedNotAvailable: "You're listed, but Available is OFF — seekers won't notify you. Turn Available on to get requests.",
    waitingClaim: "Waiting for one of them to join…",
    friendsHow: "Friends are based on your anonymous buddy code in this browser — no name, phone or email. The friendship itself is saved in our database, so you can invite each other when you're both online. A Friend's Discussion stays open for 30 minutes, then closes and its messages are deleted. If you clear this browser's site data, you lose access to that identity and its friends list. In incognito/private browsing, friends work during that session but are gone when the private window closes, because the anonymous identity is wiped.",
    banglaGifs: "Bangla movie and drama clips",
    reactTitle: "React with any emoji", searchEmoji: "Search emoji…", showMore: "Show more",
    feedbackBtn: "Feedback / Need help?",
    feedbackTitle: "Feedback / Need help?",
    feedbackIntro: "Stuck, found a bug, or something is unclear? Tell us here — a real person (the maker of UnknownBuddy) reads every message and can help you.",
    feedbackCatBug: "Bug — something is broken",
    feedbackCatStuck: "I'm stuck — I can't do something",
    feedbackCatQuestion: "Question — I need clarification",
    feedbackCatSuggestion: "Suggestion / feedback",
    feedbackMessage: "Your message",
    feedbackMessagePh: "What happened? What were you trying to do?",
    feedbackName: "Your name (required)",
    feedbackEmail: "Your email (required — so we can reply and guide you)",
    feedbackSend: "Send to the UnknownBuddy team",
    feedbackSending: "Sending…",
    feedbackThanksTitle: "Thank you, buddy!",
    feedbackThanksBody: "Your message was received. We'll reply to your email. You can keep using UnknownBuddy meanwhile.",
    feedbackError: "That didn't go through. Please try again, or email us directly:",
    feedbackDirect: "Or email us directly:",
    feedbackNeedName: "Please write your name so we know who to help.",
    feedbackNeedEmail: "Please write a correct email so we can reply and guide you.",
    feedbackNeedMessage: "Please write your message first.",
  },
  bn: {
    online: "জন অন্য বন্ধু অনলাইনে", listed: "আপনি তালিকায় আছেন", tagline: "বন্ধুর সাহায্যে বন্ধু — অজ্ঞাতভাবে।",
    asHelper: "সাহায্যকারী হিসেবে", asSeeker: "সাহায্যপ্রার্থী হিসেবে",
    liveBoard: "লাইভ বোর্ড", mySkills: "আমার দক্ষতা", mode: "মোড", myFriends: "আমার বন্ধু",
    findBuddy: "আমার বন্ধু খুঁজুন", searching: "আপনার বন্ধু খুঁজছি…", cancel: "বাতিল",
    age: "আমি মানব: ভদ্র থাকব, অজ্ঞাত থাকব, ব্যক্তিগত তথ্য দেব না।",
    ageTitle: "আপনার বয়স কত?",
    age14: "আমার বয়স ১৪–১৭", age18: "আমার বয়স ১৮+",
    ageNote: "সর্বনিম্ন বয়স ১৪+। পাবলিক মোড ১৪+ থেকে খোলা; ব্যক্তিগত ১-টু-১ চ্যাট ১৮+।",
    lockedTitle: "ব্যক্তিগত ১-টু-১ চ্যাট ১৮+",
    lockedBody: "ব্যক্তিগত চ্যাট, বন্ধু যোগ, দক্ষতা তালিকা ও ভিডিও কল প্রাপ্তবয়স্কদের জন্য। দয়ার দেয়াল পাবলিক — সবাই পোস্ট ও উত্তর দেখতে পারে — এবং ১৪+ থেকে খোলা।",
    wallInstead: "এর বদলে দয়ার দেয়ালে পাবলিক পোস্ট করুন",
    continueBtn: "চালিয়ে যান",
    ageAdult: "১৮+ নিশ্চিত · ব্যক্তিগত ১-টু-১ খোলা",
    ageTeen: "১৪–১৭ · পাবলিক মোড খোলা · ব্যক্তিগত ১-টু-১ ১৮+",
    ageUnknown: "১৪+ পাবলিক · ১৮+ ব্যক্তিগত ১-টু-১",
    changeAge: "বদলান",
    privateBadge: "১৮+ · ১-টু-১",
    publicBadge: "১৪+ · পাবলিক",
    bdOnly: "শুধু বাংলাদেশ", worldwide: "সারা বিশ্ব",
    available: "সাহায্যের জন্য উপলব্ধ", send: "পাঠান", close: "বন্ধ করুন",
    waiting: "অপেক্ষায়", helpersOnline: "অন্য সাহায্যকারী অনলাইনে",
    illHelp: "আমি সাহায্য করব", dismiss: "এখন না",
    thankYouTitle: "কেউ ইতিমধ্যে তাকে সাহায্য করছেন",
    thankYouBody: "আগ্রহের জন্য ধন্যবাদ, বন্ধু! আপনার দয়া লক্ষ্য করা হয়েছে।",
    meet: "ভিডিও", createMeet: "ভিডিও লিংক পাঠান", meetCreating: "আপনার ভিডিও রুম তৈরি হচ্ছে…", meetSetup: "ভিডিও সেটআপ হচ্ছে — একটু পরে আবার চেষ্টা করুন।",
    meetShared: "এই চ্যাটের জন্য একটাই শেয়ার করা ভিডিও লিংক — দুজনেই একই রুমে যোগ দেবেন, অনুমতির জন্য অপেক্ষা নেই।",
    meetStep: "বোতামে ট্যাপ করুন — এই চ্যাটের জন্য একটাই ভিডিও রুম তৈরি হবে এবং আপনার বন্ধুর কাছে Join কার্ড যাবে। দুজনেই সঙ্গে সঙ্গে একই রুমে যোগ দেবেন।",
    meetWarn: "যোগ দিলে একটি ভিডিও রুম খুলবে যেখানে আপনার বন্ধু আপনাকে দেখতে ও শুনতে পারবেন। স্বস্তি বোধ করলেই যোগ দিন।",
    sendLink: "ভিডিও লিংক পাঠান",
    joinMeet: "ভিডিও কলে যোগ দিন", copyLink: "লিংক কপি", copied: "কপি হয়েছে!",
    meetInvite: "শেয়ার করা ভিডিও রুম — দুজনের জন্য একই রুম, অনুমতির জন্য অপেক্ষা নেই",
    report: "রিপোর্ট", block: "ব্লক", end: "শেষ", next: "পরের বন্ধু",
    placeholder: "বন্ধুকে মেসেজ করুন…", typing: "বন্ধু লিখছে…",
    addFriend: "বন্ধু হিসেবে যোগ করুন", friendIn: "বন্ধু যোগ খুলবে", friendReady: "বন্ধু যোগ প্রস্তুত",
    friendPrompt: "২ মিনিট কথা হয়েছে — একে অপরকে বন্ধু হিসেবে যোগ করবেন?",
    waitingAccept: "তাদের গ্রহণের অপেক্ষায়…", friendAdded: "বন্ধু যোগ হয়েছে",
    ended: "চ্যাট শেষ", again: "আরেকজন বন্ধু খুঁজুন", home: "হোমে ফিরুন",
    opener: "ওপেনার", sampleAd: "নমুনা বিজ্ঞাপন",
    boardHint: "একটি দক্ষতায় ট্যাপ করলে অনলাইনে থাকা মিলে যাওয়া বন্ধুদের কাছে অনুরোধ যাবে।",
    awaiting: "জন অপেক্ষমাণ", listedNotAvail: "জন তালিকাভুক্ত, উপলব্ধ বন্ধ",
    boardCountHint: "সংখ্যাগুলো অন্য বন্ধুদের — আপনি কখনো গণনায় আসেন না। একই Chrome প্রোফাইলের উইন্ডোগুলো একই পরিচয় ভাগ করে, তাই সেগুলো একজন বন্ধু হিসেবেই গণনা হয়; আলাদা বন্ধুর জন্য ইনকগনিটো বা অন্য ব্রাউজার ব্যবহার করুন।",
    skillsHint: "আপনি কীতে সাহায্য করতে পারেন লিখুন। কারো দরকার হলে এখানে নোটিফিকেশন পাবেন।",
    customSkill: "নিজের দক্ষতা যোগ করুন…", add: "যোগ",
    noFriends: "এখনো বন্ধু নেই। ২ মিনিট কথা বলে পছন্দের কাউকে যোগ করুন।",
    invite: "ডাকুন", remove: "সরান", nickname: "ব্যক্তিগত ডাকনাম",
    wallTitle: "দয়ার দেয়াল", wallPlaceholder: "দয়ার বার্তা লিখুন…",
    reply: "উত্তর", replyPlaceholder: "সহায়ক উত্তর…", post: "পোস্ট",
    requestNote: "বন্ধুর জন্য এক লাইন (ঐচ্ছিক)",
    strictNote: "কঠোর ম্যাচিং: একই মোড + একই বিষয় + পরিপূরক ভূমিকা। কোনো এলোমেলো ফলব্যাক নেই।",
    launch: "লঞ্চ", nextPhase: "পরবর্তী", later: "পরে",
    needsHelp: "সাহায্য দরকার", inMode: "—",
    inviteFrom: "আপনাকে বন্ধুর আলোচনায় ডেকেছেন", accept: "গ্রহণ",
    friendDiscussion: "বন্ধুর আলোচনা", discussionLeft: "বাকি",
    discussionWarning: "৫ মিনিট বাকি — এই আলোচনা শীঘ্রই বন্ধ হবে। চালিয়ে যেতে নতুন কথোপকথন খুলুন।",
    discussionEndedTitle: "এই বন্ধুর আলোচনা শেষ হয়েছে",
    discussionEndedBody: "নতুন কথোপকথন খুলতে বন্ধুকে আবার ডাকুন।",
    reconnecting: "আপনার চ্যাটে আবার যুক্ত হচ্ছি…",
    chatGone: "এই চ্যাটটি আর পাওয়া যাচ্ছে না।",
    inviteAgain: "বন্ধুকে আবার ডাকুন",
    inviteSent: "আমন্ত্রণ পাঠানো হয়েছে", inviting: "ডাকছি…", invitationSent: "আমন্ত্রণ পাঠানো হয়েছে", buddyOffline: "বন্ধু এখন অফলাইনে আছেন।",
    friendBadge: "বন্ধু", inviteExpired: "সেই আমন্ত্রণটি আর পাওয়া যাচ্ছে না। বন্ধুকে আবার ডাকতে বলুন।", invitationQueued: "আমন্ত্রণ পাঠানো হয়েছে — বন্ধু UnknownBuddy খুললেই দেখতে পাবেন।",
    buddyOfflineBanner: "বন্ধু অফলাইনে আছেন — ফিরে এলে আপনার মেসেজ এখানেই পাবেন",
    offlineWord: "অফলাইনে", endDiscussion: "আলোচনা শেষ করুন",
    searchSkills: "দক্ষতা খুঁজুন…", searchGifs: "GIF খুঁজুন (mosharraf, নাটক…)",
    done: "সম্পন্ন", findingNow: "জন বন্ধু এখন খুঁজছেন",
    lookingFor: "খুঁজছি", matchingOnline: "জন অন্য মিলে যাওয়া বন্ধু অনলাইনে",
    notifiedBuddies: "জানানো হয়েছে", noMatchingYet: "এখন মিলে যাওয়া কোনো বন্ধু অনলাইনে নেই। আপনার অনুরোধ খোলা থাকবে — মিলে যাওয়া বন্ধু অনলাইনে এলে তাকে জানানো হবে।",
    hintSelf: "এই বিষয়ে তালিকাভুক্ত একমাত্র বন্ধু আপনি নিজেই — দুটি উইন্ডো একই পরিচয় ভাগ করে, নিজেকে জানানো যায় না। অন্য বন্ধুর জন্য আলাদা ব্রাউজার/ইনকগনিটো উইন্ডো ব্যবহার করুন।",
    hintNotAvailable: "একজন বন্ধু এই দক্ষতা তালিকায় রেখেছেন কিন্তু তার Available বন্ধ, তাই তাকে জানানো হয়নি। আপনার অনুরোধ খোলা থাকবে — তিনি Available চালু করলেই জানানো হবে।",
    listedNotAvailable: "আপনি তালিকায় আছেন, কিন্তু Available বন্ধ — সাহায্যপ্রার্থীরা আপনাকে জানাতে পারবে না। অনুরোধ পেতে Available চালু করুন।",
    waitingClaim: "তাদের একজন যোগ দেওয়ার অপেক্ষায়…",
    friendsHow: "বন্ধু তালিকা এই ব্রাউজারের অজ্ঞাত বন্ধু কোডের উপর ভিত্তি করে — নাম, ফোন বা ইমেইল নয়। বন্ধুত্বটি আমাদের ডাটাবেসে সংরক্ষিত থাকে, তাই দুজন অনলাইনে থাকলে একে অপরকে ডাকতে পারবেন। বন্ধুর আলোচনা ৩০ মিনিট খোলা থাকে, তারপর বন্ধ হয়ে বার্তাগুলো মুছে যায়। এই ব্রাউজারের সাইট ডেটা মুছে ফেললে সেই পরিচয় ও বন্ধু তালিকার অ্যাক্সেস হারাবেন। ইনকগনিটো/প্রাইভেট ব্রাউজিংয়ে সেই সেশনে বন্ধু কাজ করবে, কিন্তু প্রাইভেট উইন্ডো বন্ধ করলেই অজ্ঞাত পরিচয় মুছে যাওয়ায় বন্ধু তালিকাও থাকবে না।",
    banglaGifs: "বাংলা সিনেমা ও নাটকের ক্লিপ",
    reactTitle: "যেকোনো ইমোজি দিয়ে রিঅ্যাক্ট করুন", searchEmoji: "ইমোজি খুঁজুন…", showMore: "আরও দেখুন",
    feedbackBtn: "মতামত / সাহায্য দরকার?",
    feedbackTitle: "মতামত / সাহায্য দরকার?",
    feedbackIntro: "কোথাও আটকে গেছেন, কোনো সমস্যা (বাগ) পেয়েছেন, নাকি কিছু বুঝতে পারছেন না? এখানে লিখুন — একজন সত্যিকারের মানুষ (UnknownBuddy-র নির্মাতা) প্রতিটি বার্তা পড়েন এবং আপনাকে সাহায্য করতে পারবেন।",
    feedbackCatBug: "সমস্যা — কিছু কাজ করছে না",
    feedbackCatStuck: "আটকে গেছি — কিছু করতে পারছি না",
    feedbackCatQuestion: "প্রশ্ন — বুঝিয়ে বলা দরকার",
    feedbackCatSuggestion: "পরামর্শ / মতামত",
    feedbackMessage: "আপনার বার্তা",
    feedbackMessagePh: "কী হয়েছে? আপনি কী করতে চাইছিলেন?",
    feedbackName: "আপনার নাম (অবশ্যই দিতে হবে)",
    feedbackEmail: "আপনার ইমেইল (অবশ্যই দিতে হবে — উত্তর ও সাহায্যের জন্য)",
    feedbackSend: "UnknownBuddy দলকে পাঠান",
    feedbackSending: "পাঠানো হচ্ছে…",
    feedbackThanksTitle: "ধন্যবাদ, বন্ধু!",
    feedbackThanksBody: "আপনার বার্তা পেয়েছি। আপনার ইমেইলেই উত্তর দেব। এর মধ্যে UnknownBuddy ব্যবহার চালিয়ে যেতে পারেন।",
    feedbackError: "পাঠানো যায়নি। আবার চেষ্টা করুন, অথবা সরাসরি ইমেইল করুন:",
    feedbackDirect: "অথবা সরাসরি ইমেইল করুন:",
    feedbackNeedName: "আপনার নাম লিখুন, যাতে বুঝতে পারি কাকে সাহায্য করব।",
    feedbackNeedEmail: "সঠিক ইমেইল লিখুন, যাতে উত্তর দিয়ে সাহায্য করতে পারি।",
    feedbackNeedMessage: "আগে আপনার বার্তাটি লিখুন।",
  },
} as const;

function fmtMs(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export default function UnknownBuddiesApp() {
  const [screen, setScreen] = useState<Screen>("home");
  const [uiLang, setUiLang] = useState<UiLang>("en");
  const [theme, setTheme] = useState("umbrella");
  const [reducedMotion, setReducedMotion] = useState(false);
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [ageBand, setAgeBand] = useState<AgeBand | null>(null);
  const [rulesOk, setRulesOk] = useState(false);
  const [gatePurpose, setGatePurpose] = useState<"private" | "public" | null>(null);
  const [gateBand, setGateBand] = useState<AgeBand | null>(null);
  const [gateRules, setGateRules] = useState(false);
  const [mode, setMode] = useState("help-exchange");
  const [role, setRole] = useState("seeker");
  const [topic, setTopic] = useState("Programming");
  const [customTopic, setCustomTopic] = useState("");
  const [lang, setLang] = useState<LangPref>("both");
  const [bdOnly, setBdOnly] = useState(false);
  const [requestNote, setRequestNote] = useState("");
  const [online, setOnline] = useState<number | null>(null);
  const [helpersOnline, setHelpersOnline] = useState(0);
  const [waitingPeople, setWaitingPeople] = useState(0);
  const [board, setBoard] = useState<BoardSkill[]>([]);
  const [modeWaiting, setModeWaiting] = useState<Record<string, number>>({});
  const [queueCounts, setQueueCounts] = useState<Record<string, Record<string, number>>>({});
  const [matchingInfo, setMatchingInfo] = useState<MatchingInfo | null>(null);
  const [skills, setSkills] = useState<string[]>([]);
  const [available, setAvailable] = useState(false);
  const [roleTab, setRoleTab] = useState<"seeker" | "helper">("seeker");
  const [modal, setModal] = useState<Modal>(null);
  const [boardSearch, setBoardSearch] = useState("");
  const [boardModeFilter, setBoardModeFilter] = useState("all");
  const [customSkill, setCustomSkill] = useState("");
  const [session, setSession] = useState<SessionView | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [tray, setTray] = useState<Tray>(null);
  const [reactFor, setReactFor] = useState<string | null>(null);
  const [reactSearch, setReactSearch] = useState("");
  const [reactGroup, setReactGroup] = useState(0);
  const [reactVisible, setReactVisible] = useState(240);
  const [emojiGroups, setEmojiGroups] = useState<EmojiGroup[]>([]);
  const [traySearch, setTraySearch] = useState("");
  const [openerOpen, setOpenerOpen] = useState(false);
  const [openerIdx, setOpenerIdx] = useState(0);
  const [status, setStatus] = useState("");
  const [notices, setNotices] = useState<Notice[]>([]);
  const [thankYou, setThankYou] = useState<string | null>(null);
  const [meetOpen, setMeetOpen] = useState(false);
  const [meetBusy, setMeetBusy] = useState(false);
  const [meetError, setMeetError] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackCat, setFeedbackCat] = useState("stuck");
  const [feedbackMsg, setFeedbackMsg] = useState("");
  const [feedbackName, setFeedbackName] = useState("");
  const [feedbackEmail, setFeedbackEmail] = useState("");
  const [feedbackHoneypot, setFeedbackHoneypot] = useState("");
  const [feedbackState, setFeedbackState] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [feedbackError, setFeedbackError] = useState("");
  const [feedbackTried, setFeedbackTried] = useState(false);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [inviteFrom, setInviteFrom] = useState<{ fromId: string; fromCode: string } | null>(null);
  const [inviteStates, setInviteStates] = useState<Record<string, "inviting" | "sent">>({});
  const [wallPosts, setWallPosts] = useState<WallPost[]>([]);
  const [wallText, setWallText] = useState("");
  const [replyText, setReplyText] = useState<Record<string, string>>({});
  const [portal, setPortal] = useState(false);
  // Which button action is in flight, so taps show feedback instantly
  // and double-taps cannot queue duplicate requests behind slow polls.
  const [busy, setBusy] = useState<string | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  // True only while the Pusher socket + private channel are live;
  // adaptive polling relaxes then, and tightens again on disconnect.
  const [pusherConnected, setPusherConnected] = useState(false);

  const identityRef = useRef<Identity | null>(null);
  const identityCreatorRef = useRef(new IdentityCreator<Identity>());
  const ageBandRef = useRef<AgeBand | null>(null);
  const rulesRef = useRef(false);
  const pendingGateRef = useRef<(() => void) | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const syncRef = useRef<(() => Promise<void>) | null>(null);
  const syncInFlightRef = useRef(false);
  const syncQueuedRef = useRef(false);
  const lastSyncAtRef = useRef(0);
  const lastSeenSentRef = useRef<{ sessionId: string; at: number } | null>(null);
  const seenEventsRef = useRef<Set<string>>(new Set());
  const firstSyncRef = useRef(true);
  const screenRef = useRef<Screen>("home");
  const dismissedEndedRef = useRef<string | null>(null);
  // One id per tab instance: closing this tab must not mark the identity
  // offline while another tab of the same browser is still open.
  const reactTabId = useId().replace(/[^a-zA-Z0-9]/g, "");
  const tabIdRef = useRef<string>(`tab_${reactTabId}`);
  useEffect(() => { screenRef.current = screen; }, [screen]);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const t = STR[uiLang];
  const modeDef = modeById(mode) || MODES[0];

  // Leaving the ended screen dismisses that session for good, so a
  // refresh never brings the ended screen (or a blank chat) back.
  const dismissEnded = useCallback(() => {
    const id = sessionIdRef.current;
    if (id) {
      dismissedEndedRef.current = id;
      try { localStorage.setItem("ub_dismissed_ended", id); } catch { /* noop */ }
    }
  }, []);

  // ---------------------------------------------------------- bootstrap
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrating from localStorage/matchMedia (external systems)
    setReducedMotion(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    try {
      const saved = localStorage.getItem("ub_identity");
      if (saved) {
        const idn = JSON.parse(saved) as Identity;
        if (idn && typeof idn.id === "string" && typeof idn.token === "string") {
          setIdentity(idn); identityRef.current = idn;
          // Identity creation already required age + kindness rules, so a
          // stored identity restores them in a NEW tab too (sessionStorage
          // is per-tab and used to block presence/friends/invites there).
          // Server age gates remain the authority.
          if (idn.ageBand === "14-17" || idn.ageBand === "18+") {
            setAgeBand(idn.ageBand); ageBandRef.current = idn.ageBand;
            setRulesOk(true); rulesRef.current = true;
          }
        } else {
          localStorage.removeItem("ub_identity");
        }
      }
      // Age choice is remembered for this session only.
      const savedBand = sessionStorage.getItem("ub_age_band");
      if (savedBand === "14-17" || savedBand === "18+") {
        setAgeBand(savedBand); ageBandRef.current = savedBand;
      }
      if (sessionStorage.getItem("ub_rules") === "1") {
        setRulesOk(true); rulesRef.current = true;
      }
      const savedSkills = localStorage.getItem("ub_skills");
      if (savedSkills) setSkills(JSON.parse(savedSkills) as string[]);
      setAvailable(localStorage.getItem("ub_available") === "1");
      // Persisted across reloads so old inbox events never replay into
      // a blank chat, and a dismissed ended screen stays dismissed.
      const seen = JSON.parse(localStorage.getItem("ub_seen_events") || "[]") as string[];
      if (Array.isArray(seen)) seenEventsRef.current = new Set(seen.slice(-200));
      dismissedEndedRef.current = localStorage.getItem("ub_dismissed_ended");
    } catch { /* fresh start */ }
    const stored = identityRef.current;
    fetch(apiUrl("/api/public"), stored ? { headers: { Authorization: `Bearer ${stored.token}` } } : undefined)
      .then((r) => r.json()).then((d) => {
        setOnline(d.online); if (typeof d.helpersOnline === "number") setHelpersOnline(d.helpersOnline); if (typeof d.waiting === "number") setWaitingPeople(d.waiting); setBoard(d.board || []); setModeWaiting(d.modeWaiting || {});
        setQueueCounts(d.queueCounts || {});
      }).catch(() => undefined);
  }, []);

  // No sign-in step exists: the anonymous identity is created silently
  // the first time an action needs one, and a stale stored identity is
  // replaced once with the action retried — users never see auth errors.
  const createIdentity = useCallback(async (band?: AgeBand): Promise<Identity> => {
    const useBand = band || ageBandRef.current;
    if (!useBand || !rulesRef.current) throw new Error(SESSION_START_ERROR);
    const res = await fetch(apiUrl("/api/identity"), {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ageBand: useBand, rulesConfirmed: true }),
    });
    if (!res.ok) throw new Error(SESSION_START_ERROR);
    const data = (await res.json()) as Identity;
    localStorage.setItem("ub_identity", JSON.stringify(data));
    setIdentity(data); identityRef.current = data;
    return data;
  }, []);

  const ensureIdentity = useCallback(async (band?: AgeBand): Promise<Identity> => {
    if (identityRef.current) return identityRef.current;
    return identityCreatorRef.current.ensure(() => createIdentity(band));
  }, [createIdentity]);

  const api = useCallback(async (path: string, init: RequestInit = {}) => {
    const call = async () => {
      // Auto-create the anonymous identity before any authenticated call.
      if (!identityRef.current && ageBandRef.current && rulesRef.current) {
        await ensureIdentity();
      }
      const idn = identityRef.current;
      const res = await fetch(apiUrl(path), {
        ...init,
        // A hung request must not leave a button dead forever.
        signal: init.signal ?? AbortSignal.timeout(15_000),
        headers: {
          "Content-Type": "application/json",
          ...(idn ? { Authorization: `Bearer ${idn.token}` } : {}),
          ...(init.headers || {}),
        },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const message = res.status === 401
          ? SESSION_START_ERROR
          : (data.error || `${path} ${res.status}`);
        throw Object.assign(new Error(message), { data, status: res.status });
      }
      return data;
    };
    // Stale stored identity (e.g. created before the database was
    // connected): clear it, create a fresh one silently, retry once.
    return withStaleIdentityRetry(call, async () => {
      identityRef.current = null;
      setIdentity(null);
      try { localStorage.removeItem("ub_identity"); } catch { /* noop */ }
      if (ageBandRef.current && rulesRef.current) await ensureIdentity();
    });
  }, [ensureIdentity]);

  const loadFriends = useCallback(async () => {
    const band = ageBandRef.current || identityRef.current?.ageBand;
    if (!canUsePrivate(band)) return;
    if (!identityRef.current && !rulesRef.current) return;
    try {
      await ensureIdentity();
      const d = await api("/api/friends"); setFriends(d.friends || []);
    } catch { /* offline */ }
  }, [api, ensureIdentity]);

  // Invite a friend to a Friend's Discussion (friends list + Live Board).
  // The server always queues the invite with expiry, so Invitation sent
  // is honest even if the buddy's presence is momentarily stale.
  const inviteFriend = useCallback(async (friendId: string) => {
    if (inviteStates[friendId]) return;
    setInviteStates((prev) => ({ ...prev, [friendId]: "inviting" }));
    try {
      const d = await api("/api/friends/invite", {
        method: "POST", body: JSON.stringify({ friendId }),
      });
      if (d.queued || d.online) {
        setInviteStates((prev) => ({ ...prev, [friendId]: "sent" }));
        setStatus(d.online ? t.inviteSent : t.invitationQueued);
      } else throw new Error("not queued");
    } catch {
      setInviteStates((prev) => {
        const next = { ...prev }; delete next[friendId]; return next;
      });
      setStatus(t.buddyOffline);
    }
  }, [api, inviteStates, t]);

  // ---------------------------------------------------------- sync loop
  const sync = useCallback(async () => {
    if (!identityRef.current && !(ageBandRef.current && rulesRef.current)) return;
    // Coalesce polls: on a slow connection frequent intervals otherwise
    // pile up overlapping syncs that saturate the browser's per-host
    // connection pool, and button taps then wait behind polls and look
    // dead. One in flight + at most one queued re-run.
    if (syncInFlightRef.current) { syncQueuedRef.current = true; return; }
    // Background windows don't poll; visibilitychange syncs on return.
    // With several windows open this frees connections for the visible one.
    if (typeof document !== "undefined" && document.hidden && !firstSyncRef.current) return;
    syncInFlightRef.current = true;
    lastSyncAtRef.current = Date.now();
    try {
      const sid = sessionIdRef.current;
      const d = await api(`/api/sync${sid ? `?sessionId=${encodeURIComponent(sid)}` : ""}`);
      if ((d.ageBand === "14-17" || d.ageBand === "18+") && identityRef.current) {
        // Server is the age authority; a reopened tab adopts it so
        // presence, friends and invite popups work immediately.
        if (ageBandRef.current !== d.ageBand) { setAgeBand(d.ageBand); ageBandRef.current = d.ageBand; }
        if (!rulesRef.current) { setRulesOk(true); rulesRef.current = true; }
        if (identityRef.current.ageBand !== d.ageBand) {
          identityRef.current = { ...identityRef.current, ageBand: d.ageBand };
          try { localStorage.setItem("ub_identity", JSON.stringify(identityRef.current)); } catch { /* noop */ }
        }
      }
      setOnline(d.online); if (typeof d.helpersOnline === "number") setHelpersOnline(d.helpersOnline); if (typeof d.waiting === "number") setWaitingPeople(d.waiting); setBoard(d.board || []); setModeWaiting(d.modeWaiting || {});
      setQueueCounts(d.queueCounts || {});
      if (d.myRequest) setMatchingInfo(d.myRequest);
      if (Array.isArray(d.pendingNotices)) setNotices(d.pendingNotices);
      // Events are hints; the server session record is the truth. On
      // reload the inbox replays old matched/chat_ended events — acting
      // on them blindly reopened ended chats as a blank screen with no
      // exit, on every refresh. decideRestoreScreen resolves the screen
      // from session truth + which events are genuinely new.
      const firstSync = firstSyncRef.current;
      let newMatchedId: string | null = null;
      const newEndedIds: string[] = [];
      for (const ev of d.events || []) {
        if (seenEventsRef.current.has(ev.id)) continue;
        seenEventsRef.current.add(ev.id);
        if (ev.type === "matched") newMatchedId = ev.data.sessionId;
        else if (ev.type === "chat_ended") newEndedIds.push(ev.data.sessionId);
        else if (ev.type === "request_notification") {
          // Show even on first sync after reload/reopen while the
          // request is still open — suppressing it lost the modal.
          if (canUsePrivate(ageBandRef.current) &&
              (typeof ev.data.expiresAt !== "number" || Date.now() <= ev.data.expiresAt)) {
            setNotices((prev) => [...prev.filter((n) => n.requestId !== ev.data.requestId), ev.data as Notice]);
          }
        } else if (ev.type === "thank_you") {
          if (!firstSync) {
            setThankYou(String(ev.data.topic || ""));
            setNotices((prev) => prev.filter((n) => normalizeTopic(n.topic) !== normalizeTopic(String(ev.data.topic || ""))));
          }
        } else if (ev.type === "friend_invite" &&
            canUsePrivate(ageBandRef.current || identityRef.current?.ageBand)) {
          // Queued invites show on open within their expiry window; an
          // expired/replayed invite must not pop up late.
          const expiresAt = typeof ev.data.expiresAt === "number" ? ev.data.expiresAt : null;
          if (expiresAt ? Date.now() <= expiresAt
            : (!firstSync || Date.now() - (ev.at || 0) < 5 * 60_000)) {
            setInviteFrom({ fromId: ev.data.fromId, fromCode: ev.data.fromCode });
          }
        } else if (ev.type === "friend_added") {
          loadFriends();
        }
      }
      try {
        localStorage.setItem("ub_seen_events",
          JSON.stringify([...seenEventsRef.current].slice(-200)));
      } catch { /* noop */ }
      firstSyncRef.current = false;

      const sess = d.session || null;
      if (sess) {
        sessionIdRef.current = sess.id;
        setSession(sess);
        const peerMessaged = Array.isArray(d.messages) &&
          d.messages.some((m: ChatMsg) => m.from === sess.peerId);
        if (sess.peerOnline || sess.peerTyping || peerMessaged) {
          setStatus((prev) =>
            ([STR.en.buddyOffline, STR.bn.buddyOffline, STR.en.inviteSent, STR.bn.inviteSent] as string[]).includes(prev)
              ? "" : prev);
        }
        if (sess.ended && sess.endReason === "time_expired") setMessages([]);
      }
      const next = decideRestoreScreen({
        firstSync,
        current: screenRef.current,
        session: sess ? { id: sess.id, ended: Boolean(sess.ended) } : null,
        newMatchedId,
        newEndedIds,
        dismissedEndedId: dismissedEndedRef.current,
        knownSessionId: sid,
        hasOpenRequest: Boolean(d.myRequest),
      });
      if (firstSync && d.myRequest && (!sess || sess.ended)) {
        // Reloaded while searching: back to the matching screen (with
        // its cancel exit), not home and not a stale ended screen.
        setScreen("matching");
      } else if (next === "chat") {
        if (newMatchedId && newMatchedId !== sid) setMessages([]);
        setScreen("chat"); setModal(null); setStatus(""); setInviteStates({});
      } else if (next === "matching") {
        // Queued (e.g. re-search after exiting): queue screen stays up
        // with its cancel exit until a buddy actually matches.
        setScreen("matching");
      } else if (next === "ended") {
        setInviteStates({});
        setScreen("ended");
      } else if (next === "home") {
        setScreen("home");
      }
      if (newMatchedId && (!sess || sess.id !== newMatchedId) && !firstSync) {
        // Payload still carried the old session; fetch the new one now.
        sessionIdRef.current = newMatchedId;
        setTimeout(() => { void syncRef.current?.(); }, 60);
      }
      if (Array.isArray(d.messages) && d.messages.length) {
        setMessages(d.messages);
        if (sess && !sess.ended) {
          // Seen receipt only when a NEW peer message arrived — posting
          // it on every poll was a state write per user per 2.5s.
          const latestPeer = d.messages.reduce(
            (max: number, m: ChatMsg) => (m.from === sess.peerId && m.at > max ? m.at : max), 0);
          const sent = lastSeenSentRef.current;
          if (latestPeer > 0 && (!sent || sent.sessionId !== sess.id || latestPeer > sent.at)) {
            lastSeenSentRef.current = { sessionId: sess.id, at: latestPeer };
            api(`/api/sessions/${sess.id}/seen`, { method: "POST", body: "{}" }).catch(() => undefined);
          }
        }
      }
    } catch { /* transient */ } finally {
      syncInFlightRef.current = false;
      if (syncQueuedRef.current) {
        syncQueuedRef.current = false;
        setTimeout(() => { void syncRef.current?.(); }, 30);
      }
    }
  }, [api, loadFriends]);

  useEffect(() => { syncRef.current = sync; }, [sync]);

  useEffect(() => {
    if (!identity) return;
    /* eslint-disable react-hooks/set-state-in-effect -- initial server sync */
    sync();
    loadFriends();
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [identity, sync, loadFriends]);

  // Adaptive polling (free-tier capacity): chat 2.5s, queue 3s,
  // helper/claim 5s, home 15s, wall/ended 20s; with Pusher connected
  // realtime nudges sync instantly and polling relaxes to 15s/30s.
  // Jitter avoids lockstep herds; hidden tabs skip sync entirely and
  // visibilitychange/focus sync immediately on return.
  const syncActivity = deriveSyncActivity({
    screen,
    sessionEnded: Boolean(session?.ended),
    hasClaimNotice: notices.length > 0,
    available,
    skillCount: skills.length,
  });
  useEffect(() => {
    if (!identity) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    const schedule = () => {
      if (stopped) return;
      const hidden = typeof document !== "undefined" && document.hidden;
      const base = syncIntervalMs(hidden ? "hidden" : syncActivity, pusherConnected);
      timer = setTimeout(() => {
        if (typeof document === "undefined" || !document.hidden) void sync();
        schedule();
      }, jitteredIntervalMs(base));
    };
    schedule();
    return () => { stopped = true; if (timer) clearTimeout(timer); };
  }, [identity, sync, syncActivity, pusherConnected]);

  // Presence heartbeat (skills + availability feed the live board).
  const sendPresence = useCallback(async (nextSkills?: string[], nextAvailable?: boolean) => {
    // A stored identity restores presence in a new tab even before any
    // per-tab age/rules state exists; server gates still apply.
    if (!identityRef.current && (!ageBandRef.current || !rulesRef.current)) return;
    try {
      await ensureIdentity();
      const adult = canUsePrivate(ageBandRef.current || identityRef.current?.ageBand);
      // Heartbeat with no explicit change: adopt the latest listing saved
      // by ANY tab in this profile instead of overwriting it with this
      // tab's possibly stale in-memory skills/available.
      let effSkills = nextSkills ?? skills;
      let effAvailable = nextAvailable ?? available;
      if (nextSkills === undefined) {
        try {
          const saved = localStorage.getItem("ub_skills");
          if (saved) effSkills = JSON.parse(saved) as string[];
          effAvailable = localStorage.getItem("ub_available") === "1";
          if (JSON.stringify(effSkills) !== JSON.stringify(skills)) setSkills(effSkills);
          if (effAvailable !== available) setAvailable(effAvailable);
        } catch { /* storage unavailable */ }
      }
      const d = await api("/api/presence", {
        method: "POST",
        body: JSON.stringify({
          skills: adult ? effSkills : [],
          available: adult && effAvailable,
          tabId: tabIdRef.current,
        }),
      });
      setOnline(d.online); if (typeof d.helpersOnline === "number") setHelpersOnline(d.helpersOnline); if (typeof d.waiting === "number") setWaitingPeople(d.waiting); setBoard(d.board || []); setModeWaiting(d.modeWaiting || {});
      setQueueCounts(d.queueCounts || {});
    } catch { /* transient */ }
  }, [api, ensureIdentity, skills, available]);

  useEffect(() => { syncRef.current = sync; }, [sync]);

  useEffect(() => {
    if (!identity) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial presence heartbeat
    sendPresence();
    // Heartbeat 25s (was 12s): server grace is 90s, so background
    // throttling (~60s) still keeps helpers listed, at half the writes.
    // Hidden tabs keep heartbeating for exactly that reason; only sync
    // pauses in the background.
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    const schedule = () => {
      if (stopped) return;
      timer = setTimeout(() => { void sendPresence(); schedule(); },
        heartbeatIntervalMs());
    };
    schedule();
    // Leaving for good: drop queue + presence immediately (keepalive fetch
    // can carry the Authorization header; sendBeacon cannot). Returning
    // to a backgrounded tab refreshes presence/sync right away so the
    // server TTL never leaves a stale ghost or a missing buddy.
    const onPageHide = () => {
      const idn = identityRef.current;
      if (!idn) return;
      fetch(apiUrl("/api/presence/offline"), {
        method: "POST", keepalive: true,
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${idn.token}` },
        body: JSON.stringify({ tabId: tabIdRef.current }),
      }).catch(() => undefined);
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") { sendPresence(); sync(); }
    };
    const onPageShow = () => { sendPresence(); sync(); };
    // Focus/online: catch up immediately instead of waiting out a
    // relaxed idle interval (throttled so focus+visibility don't double).
    const onFocus = () => {
      if (document.hidden) return;
      if (Date.now() - lastSyncAtRef.current < 2_000) return;
      sync();
    };
    const onOnline = () => { sendPresence(); sync(); };
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("focus", onFocus);
    window.addEventListener("online", onOnline);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("online", onOnline);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [identity, sendPresence, sync]);

  // Pusher realtime when configured: server nudges trigger an immediate
  // sync, and adaptive polling relaxes to a safety net only while the
  // socket + private channel are actually live. Any disconnect/error
  // flips pusherConnected off, restoring fast polling automatically.
  // No keys = graceful polling-only, exactly as before.
  useEffect(() => {
    const key = process.env.NEXT_PUBLIC_PUSHER_KEY;
    const cluster = process.env.NEXT_PUBLIC_PUSHER_CLUSTER;
    if (!identity || !key || !cluster) return;
    let pusher: { disconnect: () => void } | null = null;
    let cancelled = false;
    import("pusher-js").then(({ default: Pusher }) => {
      if (cancelled) return;
      const client = new Pusher(key, {
        cluster,
        authEndpoint: apiUrl("/api/pusher/auth"),
        auth: { headers: { Authorization: `Bearer ${identity.token}` } },
      });
      pusher = client;
      const channel = client.subscribe(`private-user-${identity.id}`);
      channel.bind("update", () => { sync(); });
      // Only relax polling once the private channel is authorized;
      // a socket that connects but fails auth must not slow updates.
      channel.bind("pusher:subscription_succeeded", () => {
        if (!cancelled) { setPusherConnected(true); sync(); }
      });
      channel.bind("pusher:subscription_error", () => {
        if (!cancelled) setPusherConnected(false);
      });
      const drop = () => { if (!cancelled) setPusherConnected(false); };
      client.connection.bind("disconnected", drop);
      client.connection.bind("unavailable", drop);
      client.connection.bind("failed", drop);
      client.connection.bind("error", drop);
    }).catch(() => { if (!cancelled) setPusherConnected(false); });
    return () => {
      cancelled = true;
      setPusherConnected(false);
      pusher?.disconnect();
    };
  }, [identity, sync]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: reducedMotion ? "auto" : "smooth" });
  }, [messages, reducedMotion]);

  useEffect(() => {
    const iv = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(iv);
  }, []);

  // Esc closes tray / modals.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setTray(null); setModal(null); setMeetOpen(false); setReportOpen(false); setReactFor(null); setFeedbackOpen(false); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ---------------------------------------------------------- age gate
  // The age choice + kindness rules always appear inside a modal, right
  // where the user tapped — never as a checkbox hidden outside it.
  function openGate(purpose: "private" | "public", pending?: () => void) {
    pendingGateRef.current = pending || null;
    setGateBand(ageBandRef.current);
    setGateRules(rulesRef.current);
    setGatePurpose(purpose);
  }
  function requireGate(purpose: "private" | "public", action: () => void) {
    const band = ageBandRef.current;
    const ok = rulesRef.current &&
      (purpose === "private" ? canUsePrivate(band) : band !== null);
    if (ok) action();
    else openGate(purpose, action);
  }
  async function confirmAge(band: AgeBand, rules: boolean) {
    setAgeBand(band); ageBandRef.current = band;
    setRulesOk(rules); rulesRef.current = rules;
    try {
      sessionStorage.setItem("ub_age_band", band);
      if (rules) sessionStorage.setItem("ub_rules", "1");
      else sessionStorage.removeItem("ub_rules");
    } catch { /* session storage unavailable */ }
    if (!rules) return;
    // Sync the band to the server identity so API gates enforce it.
    if (identityRef.current) {
      if (identityRef.current.ageBand !== band) {
        await api("/api/age", {
          method: "POST", body: JSON.stringify({ ageBand: band, rulesConfirmed: true }),
        });
        const updated = { ...identityRef.current, ageBand: band };
        identityRef.current = updated; setIdentity(updated);
        localStorage.setItem("ub_identity", JSON.stringify(updated));
      }
    } else {
      await ensureIdentity(band);
    }
    if (!canUsePrivate(band)) { setNotices([]); setInviteFrom(null); setFriends([]); }
    else loadFriends();
  }

  // ---------------------------------------------------------- actions
  function startRequest(overrides?: { mode: string; role: string; topic: string }) {
    const m0 = overrides?.mode || mode;
    if (m0 === "kindness-wall") { openWall(); return; }
    requireGate("private", () => { void doStartRequest(overrides); });
  }
  async function doStartRequest(overrides?: { mode: string; role: string; topic: string }) {
    const m = overrides?.mode || mode;
    const r = overrides?.role || role;
    const top = (overrides?.topic || (customTopic.trim() || topic)).trim();
    if (m === "kindness-wall") { openWall(); return; }
    // Re-searching after a chat: drop the dead session completely so no
    // poll can resurrect its ended screen over the fresh queue screen.
    if (busy === "start") return;
    setBusy("start");
    dismissEnded();
    sessionIdRef.current = null;
    setSession(null); setMessages([]);
    setPortal(true); setStatus("");
    try {
      await ensureIdentity();
      const d = await api("/api/requests", {
        method: "POST",
        body: JSON.stringify({
          mode: m, role: r, topic: top, lang,
          scope: bdOnly ? "bd-only" : "worldwide", message: requestNote,
        }),
      });
      setModal(null);
      if (d.matched) {
        sessionIdRef.current = d.sessionId;
        setMessages([]); setScreen("chat");
        sync();
      } else {
        setMatchingInfo({
          id: d.requestId,
          mode: d.mode || m, role: d.role || r, topic: d.topic || top,
          neededRole: d.neededRole ?? null,
          matchingOnline: d.matchingOnline ?? 0,
          matchingCodes: d.matchingCodes || [],
          notified: d.notified ?? 0, notifiedCodes: d.notifiedCodes || [],
          hint: d.hint ?? null,
        });
        setScreen("matching");
        setStatus("");
        sync();
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Could not start matching.");
    } finally {
      setBusy(null);
      setTimeout(() => setPortal(false), reducedMotion ? 50 : 650);
    }
  }

  function claimNotice(notice: Notice) {
    requireGate("private", () => { void doClaimNotice(notice); });
  }
  async function doClaimNotice(notice: Notice) {
    if (busy) return;
    setBusy(`claim:${notice.requestId}`);
    try {
      await ensureIdentity();
      const d = await api(`/api/requests/${notice.requestId}/claim`, {
        method: "POST",
        body: JSON.stringify({ lang, scope: bdOnly ? "bd-only" : "worldwide" }),
      });
      setNotices((prev) => prev.filter((n) => n.requestId !== notice.requestId));
      sessionIdRef.current = d.sessionId;
      setMessages([]); setScreen("chat"); setModal(null);
      sync();
    } catch (err) {
      const e = err as Error & { data?: { thankYou?: boolean } };
      setNotices((prev) => prev.filter((n) => n.requestId !== notice.requestId));
      if (e.data?.thankYou) setThankYou(notice.topic);
      else setStatus(e.message);
    } finally { setBusy(null); }
  }

  async function sendMessage(kind: string, textRaw: string) {
    const sid = sessionIdRef.current;
    const text = textRaw.trim();
    if (!sid || !text || !identityRef.current) return;
    const optimistic: ChatMsg = {
      id: `tmp-${Date.now()}`, sessionId: sid, from: identityRef.current.id,
      kind, text: kind === "text" ? filterPersonalInfo(text).text : text, at: Date.now(),
    };
    setMessages((prev) => [...prev, optimistic]);
    setInput("");
    try {
      await api(`/api/sessions/${sid}/message`, {
        method: "POST", body: JSON.stringify({ kind, text }),
      });
      sync();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Message failed.");
    }
  }

  async function sendMeet() {
    const sid = sessionIdRef.current;
    if (!sid || meetBusy) return;
    setMeetBusy(true); setMeetError("");
    try {
      await api(`/api/sessions/${sid}/message`, {
        method: "POST", body: JSON.stringify({ kind: "meet" }),
      });
      setMeetOpen(false);
      sync();
    } catch (err) {
      const e = err as Error & { data?: { code?: string } };
      setMeetError(e.data?.code === "MEET_NOT_CONFIGURED" ? t.meetSetup : e.message);
    } finally { setMeetBusy(false); }
  }

  function onInputChange(v: string) {
    setInput(v);
    const sid = sessionIdRef.current;
    if (!sid || !v) return;
    if (typingTimer.current) return;
    api(`/api/sessions/${sid}/typing`, { method: "POST", body: "{}" }).catch(() => undefined);
    typingTimer.current = setTimeout(() => { typingTimer.current = null; }, 3000);
  }

  async function sessionAction(action: string, body: Record<string, unknown> = {}) {
    const sid = sessionIdRef.current;
    if (!sid) return;
    const key = action === "friend" || action === "end"
      ? `${action}:${String(body.action || "")}` : null;
    if (key && busy) return;
    if (key) setBusy(key);
    try {
      await api(`/api/sessions/${sid}/${action}`, { method: "POST", body: JSON.stringify(body) });
      sync();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Action failed.");
    } finally {
      if (key) setBusy(null);
    }
  }

  // Full keyboard emoji set loads lazily the first time the picker opens,
  // so the ~3,700-emoji dataset stays out of the initial bundle.
  useEffect(() => {
    if (!reactFor || emojiGroups.length) return;
    import("@shared/emoji-data").then((m) => setEmojiGroups(m.EMOJI_GROUPS)).catch(() => undefined);
  }, [reactFor, emojiGroups.length]);

  function chooseReaction(messageId: string, emoji: string) {
    const myId = identityRef.current?.id;
    // Optimistic toggle/replace; server + sync confirm for both buddies.
    if (myId) {
      setMessages((prev) => prev.map((m) => {
        if (m.id !== messageId) return m;
        const reactions = { ...(m.reactions || {}) };
        if (reactions[myId] === emoji) delete reactions[myId];
        else reactions[myId] = emoji;
        return { ...m, reactions, reaction: undefined };
      }));
    }
    setReactFor(null); setReactSearch("");
    void sessionAction("reaction", { messageId, emoji });
  }

  async function endChat(next: boolean) {
    await sessionAction("end");
    sessionIdRef.current = null;
    setSession(null); setMessages([]); setTray(null);
    if (next) startRequest();
    else setScreen("ended");
  }

  function submitWallPost() {
    requireGate("public", () => { void doSubmitWallPost(); });
  }
  async function doSubmitWallPost() {
    try {
      await ensureIdentity();
      await api("/api/wall", { method: "POST", body: JSON.stringify({ text: wallText }) });
      setWallText(""); openWall();
    } catch (err) { setStatus(err instanceof Error ? err.message : "Failed."); }
  }
  function submitWallReply(postId: string) {
    requireGate("public", () => { void doSubmitWallReply(postId); });
  }
  async function doSubmitWallReply(postId: string) {
    try {
      await ensureIdentity();
      await api(`/api/wall/${postId}/reply`, {
        method: "POST", body: JSON.stringify({ text: replyText[postId] || "" }),
      });
      setReplyText({ ...replyText, [postId]: "" }); openWall();
    } catch (err) { setStatus(err instanceof Error ? err.message : "Failed."); }
  }
  async function openWall() {
    setModal(null); setScreen("wall");
    try {
      const d = await fetch(apiUrl("/api/wall")).then((r) => r.json());
      setWallPosts(d.posts || []);
    } catch { /* offline */ }
  }

  function saveSkills(next: string[], avail: boolean) {
    if (!canUsePrivate(ageBandRef.current) || !rulesRef.current) {
      requireGate("private", () => saveSkills(next, avail));
      return;
    }
    setSkills(next); setAvailable(avail);
    localStorage.setItem("ub_skills", JSON.stringify(next));
    localStorage.setItem("ub_available", avail ? "1" : "0");
    void sendPresence(next, avail);
  }

  const unlockMs = (session?.friendUnlockSeconds || 120) * 1000;
  const activeMs = session ? session.activeMs + (screen === "chat" && !session.ended ? 1000 : 0) : 0;
  // Friend's Discussion countdown ticks locally every second (nowTick);
  // the server expiresAt is the truth and sync confirms the close.
  const discussionRemainingMs = session?.friendChat
    ? (session.expiresAt ? Math.max(0, session.expiresAt - nowTick) : session.remainingMs ?? null)
    : null;
  const discussionWarning = discussionRemainingMs !== null && !session?.ended &&
    discussionRemainingMs > 0 && discussionRemainingMs <= 5 * 60_000;
  const unlocked = activeMs >= unlockMs;
  // At zero the discussion closes itself on this side too, without waiting
  // for the next poll; sync then confirms the server-side purge.
  useEffect(() => {
    if (screen === "chat" && session?.friendChat && !session.ended &&
        discussionRemainingMs !== null && discussionRemainingMs <= 0) {
      /* eslint-disable react-hooks/set-state-in-effect -- timer-driven close */
      setMessages([]);
      setSession((prev) => prev ? { ...prev, ended: true, endReason: "time_expired" } : prev);
      setScreen("ended");
      /* eslint-enable react-hooks/set-state-in-effect */
      sync();
    }
  }, [screen, session, discussionRemainingMs, sync]);
  const inChatFlow = screen === "matching" || screen === "chat" || screen === "ended";
  function pickMode(m: (typeof MODES)[number]) {
    const select = () => { setMode(m.id); setRole(m.roles[0].id); setTopic(m.topics[0]); setCustomTopic(""); };
    if (isPrivateMode(m.id) && !canUsePrivate(ageBandRef.current)) { select(); openGate("private", select); }
    else select();
  }
  const openerList = ICEBREAKERS[session?.mode || mode] || ICEBREAKERS["help-exchange"];
  const opener = openerList[openerIdx % openerList.length];

  const filteredBoard = useMemo(() => board.filter((b) => {
    if (boardModeFilter !== "all" && !b.modes.includes(boardModeFilter) &&
        !MODES.some((m) => m.id === boardModeFilter && m.topics.some((tp) => normalizeTopic(tp) === normalizeTopic(b.skill)))) {
      return false;
    }
    return b.skill.toLowerCase().includes(boardSearch.toLowerCase());
  }), [board, boardSearch, boardModeFilter]);

  const filteredGifs = useMemo(() => {
    const q = traySearch.trim().toLowerCase();
    if (!q) return BANGLA_GIFS;
    return BANGLA_GIFS.filter((g) =>
      g.caption.toLowerCase().includes(q) || g.search.includes(q) || g.tag.includes(q));
  }, [traySearch]);

  const phaseLabel = (phase: string) => phase === "launch"
    ? <><Icon name="zap" size={13} anim="pulse" /> {t.launch}</>
    : phase === "next"
      ? <><Icon name="skip" size={13} /> {t.nextPhase}</>
      : <><Icon name="moon" size={13} /> {t.later}</>;

  // ---------------------------------------------------------- render
  const openFeedback = () => { setFeedbackState("idle"); setFeedbackError(""); setFeedbackTried(false); setFeedbackOpen(true); };
  const submitFeedback = async () => {
    setFeedbackTried(true);
    if (feedbackMsg.trim().length < 3 || feedbackName.trim().length < 2 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(feedbackEmail.trim())) return;
    setFeedbackState("sending"); setFeedbackError("");
    try {
      const idn = identityRef.current;
      const res = await fetch(apiUrl("/api/feedback"), {
        method: "POST",
        signal: AbortSignal.timeout(20_000),
        headers: {
          "Content-Type": "application/json",
          ...(idn ? { Authorization: `Bearer ${idn.token}` } : {}),
        },
        body: JSON.stringify({
          category: feedbackCat, message: feedbackMsg.trim(),
          name: feedbackName.trim(), replyEmail: feedbackEmail.trim(),
          website: feedbackHoneypot,
          context: `screen=${screen} lang=${uiLang} theme=${theme} page=${window.location.pathname}`,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || t.feedbackError);
      // FormSubmit blocks datacenter/server IPs (403 challenge), so the
      // email relay also runs from the user's real browser. The stored
      // copy above is the source of truth either way.
      if (!data.emailed) {
        await fetch("https://formsubmit.co/ajax/unknownbuddies.parent%40gmail.com", {
          method: "POST",
          headers: { "Content-Type": "application/json", Accept: "application/json" },
          signal: AbortSignal.timeout(10_000),
          body: JSON.stringify({
            _subject: `[UnknownBuddy] Feedback (${feedbackCat})`,
            _template: "table", _url: window.location.href,
            _replyto: feedbackEmail.trim(),
            Category: feedbackCat, Message: feedbackMsg.trim(),
            Name: feedbackName.trim(), "Reply email": feedbackEmail.trim(),
            "Feedback ID": data.id || "",
            Context: `screen=${screen} lang=${uiLang} theme=${theme}`,
          }),
        }).catch(() => undefined);
      }
      setFeedbackState("sent"); setFeedbackMsg("");
    } catch (err) {
      setFeedbackState("error");
      setFeedbackError(err instanceof Error && err.message ? err.message : t.feedbackError);
    }
  };



  // Helper / Seeker panels live up top, not at the far bottom: stacked in
  // the desktop left rail under the heading, tabbed near the top on
  // mobile/tablet (CSS shows only one copy per breakpoint).
  const helperPanel = (
    <div className="role-section helper">
      <div className="role-head">
        <div className="role-badge"><Icon name="heart" size={20} anim="pulse" /></div>
        <div><h3>{t.asHelper}</h3><p>{t.skillsHint}</p></div>
      </div>
      <p className="role-stats">
        <span className="live-dot" /> {online === null ? helpersOnline : Math.min(helpersOnline, online)} {t.helpersOnline}
        {" · "}{online === null ? waitingPeople : Math.min(waitingPeople, online)} {t.waiting}
        {" · "}7 {t.mode}
      </p>
      <div className="tile-grid">
        <button className="tile wide" onClick={() => setModal("skills")}>
          <span className="tile-icon ti-skills"><Icon name="tool" size={20} anim="nudge" /></span>
          <span><span className="tile-title">{t.mySkills}</span>
          <span className="tile-meta">{ageBand === "14-17" ? t.privateBadge : `${skills.length ? skills.slice(0, 3).join(", ") + (skills.length > 3 ? "…" : "") : t.skillsHint} · ${available ? "Available" : "Off"}`}</span></span>
          <span className="chev"><Icon name="chevron" size={18} /></span>
        </button>
      </div>
    </div>
  );
  const seekerPanel = (
    <div className="role-section seeker">
      <div className="role-head">
        <div className="role-badge"><Icon name="search" size={20} anim="nudge" /></div>
        <div><h3>{t.asSeeker}</h3><p>{t.boardHint}</p></div>
      </div>
      <div className="tile-grid">
        <button className="tile wide" onClick={() => setModal("board")}>
          <span className="tile-icon ti-board"><Icon name="clipboard" size={20} /></span>
          <span><span className="tile-title">{t.liveBoard}</span>
          <span className="tile-meta">{board.slice(0, 3).map((b) => `${b.skill} (${b.online})`).join(" · ") || t.boardHint}</span></span>
          <span className="chev"><Icon name="chevron" size={18} /></span>
        </button>
        <button className="tile" onClick={() => setModal("mode")}>
          <span className="tile-icon ti-modes"><ModeIcon modeId={modeDef.id} size={20} /></span>
          <span><span className="tile-title">{t.mode}: {modeDef[uiLang]}</span>
          <span className="tile-meta">{phaseLabel(modeDef.phase)}</span></span>
          <span className="chev"><Icon name="chevron" size={18} /></span>
        </button>
        <button className="tile" onClick={() => { setModal("friends"); loadFriends(); }}>
          <span className="tile-icon ti-friends"><Icon name="users" size={20} anim="float" /></span>
          <span><span className="tile-title">{t.myFriends}</span>
          <span className="tile-meta">{ageBand === "14-17" ? t.privateBadge : `${friends.length} · ${friends.filter((f) => f.online).length} online`}</span></span>
          <span className="chev"><Icon name="chevron" size={18} /></span>
        </button>
      </div>
    </div>
  );

  return (
    <div className={`shell ${reducedMotion ? "reduced-motion" : ""}`} data-theme={theme} data-screen={screen}>
      <div className="blob blob-1" aria-hidden="true" />
      <div className="blob blob-2" aria-hidden="true" />
      {portal && (
        <div className="portal" aria-hidden="true">
          <div className="portal-core">
            <div className="portal-ring" /><div className="portal-ring r2" />
            <div className="portal-ring r3" /><div className="portal-glow" />
          </div>
        </div>
      )}

      {/* Helper request notifications, top corner */}
      <div className="notice-stack" aria-live="polite">
        {canUsePrivate(ageBand) && notices.map((n) => {
          const m = modeById(n.mode);
          const secs = Math.max(0, Math.ceil((n.expiresAt - nowTick) / 1000));
          const total = 60;
          return (
            <div key={n.requestId} className="notice-card">
              <div className="row">
                <div className="bell"><Icon name="bell" size={20} anim="ring" /></div>
                <div>
                  <div className="k">{uiLang === "bn" ? "সাহায্যের অনুরোধ" : "Help request"}</div>
                  <h3>{n.fromCode} {t.needsHelp} {n.topic}</h3>
                </div>
              </div>
              <div className="muted small">{m && <ModeIcon modeId={m.id} size={14} />} {m?.[uiLang]} · {secs}s</div>
              {n.message && <div className="notice-problem">“{n.message}”</div>}
              <div className="countdown-track"><div style={{ width: `${Math.min(100, (secs / total) * 100)}%` }} /></div>
              <div className="row">
                <button className="primary-btn small" disabled={busy === `claim:${n.requestId}`}
                  onClick={() => claimNotice(n)}>
                  {busy === `claim:${n.requestId}` ? <Spinner /> : <><Icon name="hand" size={16} anim="nudge" /> {t.illHelp}</>}
                </button>
                <button className="ghost-btn" onClick={() =>
                  setNotices((prev) => prev.filter((x) => x.requestId !== n.requestId))}>{t.dismiss}</button>
              </div>
            </div>
          );
        })}
      </div>

      <div className={`layout ${inChatFlow ? "focused" : ""} ${ADS_ENABLED ? "ads-on" : "ads-off"}`}>
        {ADS_ENABLED && (
        <aside className="ad-rail ad-left" aria-label={t.sampleAd}>
          <div className="sample-ad ad-food">
            <span className="sample-label">{t.sampleAd}</span>
            <div className="ad-brand"><span className="ad-logo">🛵</span> SnackDash</div>
            <h3 className="ad-headline">Hungry?<br />Hot &amp; fresh.</h3>
            <p className="ad-sub">Your favourite food, delivered hot to your door in minutes.</p>
            <div className="ad-visual">
              <div className="ad-plate">🍔</div>
              <span className="ad-orbit o1">🍟</span><span className="ad-orbit o2">🥤</span><span className="ad-orbit o3">🍕</span>
            </div>
            <div className="ad-chips"><span>🍛 Rice bowls</span><span>🍔 Burgers</span><span>⚡ Fast delivery</span></div>
            <div className="ad-cta">Order tasty →</div>
            <div className="ad-foot">SnackDash · Sample creative</div>
          </div>
        </aside>
        )}

        <aside className="rail" aria-hidden={inChatFlow}>
          <div className="brandline">
            <div className="logo-orb"><BrandMark size={46} /></div>
            <div><strong>UnknownBuddy</strong><small>{t.tagline}</small></div>
          </div>
          <h1>{uiLang === "bn" ? <>একটি অ্যাপ।<br />সাহায্যের<br />সাতটি <span className="grad-text">উপায়।</span></> : <>Need help?<br />Find a <span className="grad-text">buddy.</span></>}</h1>
          <p className="lede">{uiLang === "bn"
            ? "অজ্ঞাতভাবে একজন বন্ধুর সাথে মিলুন — সাহায্য, পড়াশোনা, দক্ষতা বিনিময়, মক ইন্টারভিউ আরো অনেক কিছু। সাইনআপ নেই, চ্যাট অস্থায়ী।"
            : "UnknownBuddy matches you anonymously with one buddy — to get help or give help with study, skills, interviews and local advice. Free, no sign-up."}</p>
          <div className="rail-roles">{seekerPanel}{helperPanel}</div>
          <p className="note">{t.strictNote}</p>
        </aside>

        <main className="stage">
          <header className="topbar">
            <div className="brand-block">
              <button className="brand" onClick={() => setScreen("home")}>
                <span className="mini-orb"><BrandMark size={30} /></span> UnknownBuddy
              </button>
              <div className="online-line" aria-live="polite">
                <span className="online-dot" />
                <span><b>{online === null ? "…" : online}</b> {uiLang === "en" && online === 1 ? "other buddy online" : t.online}</span>
                {canUsePrivate(ageBand) && available && skills.length > 0 && (
                  <span className="listed-chip">· <Icon name="check" size={13} /> {t.listed}</span>
                )}
              </div>
            </div>
            <span className="proto-badge">14+</span>
            <div className="spacer" />
            <button className="icon-btn" aria-label={t.myFriends}
              onClick={() => { setModal("friends"); loadFriends(); }}>
              <Icon name="users" size={20} anim="nudge" />{friends.length > 0 && <span className="friends-badge">{friends.length}</span>}
            </button>
            <div className="theme-dots" role="group" aria-label="Theme">
              {(["umbrella", "shelter", "rain"] as const).map((th) => (
                <button key={th} aria-label={`${th} theme`}
                  className={`theme-dot td-${th} ${theme === th ? "on" : ""}`}
                  onClick={() => setTheme(th)} />
              ))}
            </div>
            <div className="lang-toggle" role="group" aria-label="Language">
              <button className={uiLang === "en" ? "on" : ""} onClick={() => setUiLang("en")}>EN</button>
              <button className={uiLang === "bn" ? "on" : ""} onClick={() => setUiLang("bn")}>বাংলা</button>
            </div>
            <button className="icon-btn motion-btn" aria-label="Reduced motion" onClick={() => setReducedMotion(!reducedMotion)}>
              {reducedMotion ? <Icon name="play" size={18} /> : <Icon name="activity" size={18} anim="pulse" />}
            </button>
          </header>
          <button className="feedback-strip" onClick={openFeedback}>
            <Icon name="hand" size={17} anim="nudge" />
            <span><strong>{t.feedbackBtn}</strong> <span className="feedback-strip-sub">{t.feedbackIntro}</span></span>
            <span className="chev"><Icon name="chevron" size={17} /></span>
          </button>

          {screen === "home" && (
            <section className="screen">
              <div className="home-scroll">
              <div className="dash-hero">
                <p className="hero-eyebrow">{uiLang === "bn" ? "ফ্রি · সাইনআপ নেই · অজ্ঞাত" : "Free · No sign-up · Anonymous"}</p>
                <h2>{uiLang === "bn" ? <>সাহায্য দরকার?<br />নাকি <span className="grad-text">সাহায্য করতে পারবেন?</span></> : <>Need help?<br />Or can you <span className="grad-text">help someone?</span></>}</h2>
                <p>{uiLang === "bn" ? "UnknownBuddy আপনাকে একজন বন্ধুর সাথে মিলিয়ে দেয় — পড়াশোনা, দক্ষতা শেখা, মক ইন্টারভিউ, নতুন জায়গায় পরামর্শ আরো অনেক কিছুর জন্য।" : "UnknownBuddy matches you with one buddy for study, learning a skill, mock interviews, local advice and more."}</p>
                <ol className="how-steps">
                  <li><b>1</b>{uiLang === "bn" ? "কী দরকার বাছুন" : "Pick what you need"}</li>
                  <li><b>2</b>{uiLang === "bn" ? "Find my buddy চাপুন" : "Tap Find my buddy"}</li>
                  <li><b>3</b>{uiLang === "bn" ? "বন্ধুর সাথে চ্যাট করুন" : "Chat with your buddy"}</li>
                </ol>
                <div className="intent-row">
                  <button className={role === modeDef.roles[0].id ? "intent-btn on" : "intent-btn"} onClick={() => { setRoleTab("seeker"); setRole(modeDef.roles[0].id); document.getElementById("find-card")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}><Icon name="search" size={18} /> {uiLang === "bn" ? "আমার সাহায্য দরকার" : "I need help"}</button>
                  <button className={role === modeDef.roles[1].id ? "intent-btn on" : "intent-btn"} onClick={() => { setRoleTab("helper"); setRole(modeDef.roles[1].id); document.getElementById("find-card")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}><Icon name="heart" size={18} /> {uiLang === "bn" ? "আমি সাহায্য করতে পারি" : "I can help"}</button>
                </div>
              </div>
              <section className="role-tabs-wrap" aria-label={`${t.asSeeker} / ${t.asHelper}`}>
                <div className="role-tabs" role="tablist">
                  <button role="tab" aria-selected={roleTab === "seeker"} className={roleTab === "seeker" ? "on" : ""} onClick={() => setRoleTab("seeker")}><Icon name="search" size={16} /> {t.asSeeker}</button>
                  <button role="tab" aria-selected={roleTab === "helper"} className={roleTab === "helper" ? "on" : ""} onClick={() => setRoleTab("helper")}><Icon name="heart" size={16} /> {t.asHelper}</button>
                </div>
                {roleTab === "seeker" ? seekerPanel : helperPanel}
              </section>
              <section className="quick-modes" aria-label={uiLang === "bn" ? "একটি উপায় বাছুন" : "Choose how"}>
                <div className="quick-head"><h3>{uiLang === "bn" ? "কীভাবে সাহায্য চান?" : "What do you need?"}</h3><span>{uiLang === "bn" ? "একটিতে ট্যাপ করুন" : "Tap one"}</span></div>
                <div className="quick-grid">
                  {MODES.map((m) => (
                    <button key={m.id} className={`quick-mode ${mode === m.id ? "selected" : ""}`} aria-pressed={mode === m.id} onClick={() => pickMode(m)}>
                      <span className="qm-icon"><ModeIcon modeId={m.id} size={21} /></span>
                      <span className="qm-text"><b>{m[uiLang]}</b><small>{uiLang === "bn" ? m.taglineBn : m.taglineEn}</small></span>
                      <span className="qm-age">{isPrivateMode(m.id) ? "18+" : "14+"}</span>
                    </button>
                  ))}
                </div>
              </section>

              <section className="session-card" id="find-card">
                <div className="session-head">
                  <h3>{uiLang === "bn" ? "বন্ধু খুঁজুন" : "Find your buddy"}</h3>
                  <span className="session-pill"><ModeIcon modeId={modeDef.id} size={15} /> {modeDef[uiLang]}</span>
                </div>
                <p className="session-summary">{uiLang === "bn" ? modeDef.taglineBn : modeDef.taglineEn}</p>
                {mode !== "kindness-wall" && (
                  <>
                    <div className="field-label">{uiLang === "bn" ? "আপনার ভূমিকা" : "Your role"}</div>
                    <div className="segmented">
                      {modeDef.roles.map((r) => {
                        const q = queueCounts[mode]?.[r.id] || 0;
                        return (
                          <button key={r.id} className={`role-btn ${role === r.id ? "selected" : ""}`}
                            title={`${q} ${t.findingNow}`} aria-label={`${r[uiLang]} — ${q} ${t.findingNow}`}
                            onClick={() => setRole(r.id)}>
                            {r[uiLang]}
                            <span className={`queue-badge ${q ? "" : "zero"}`} aria-hidden="true">{q}</span>
                          </button>
                        );
                      })}
                    </div>
                    <div className="field-label">{uiLang === "bn" ? "বিষয়" : "Topic"}</div>
                    <div className="chip-grid">
                      {modeDef.topics.map((tp) => (
                        <button key={tp}
                          className={`chip ${topic === tp && !customTopic ? "selected" : ""}`}
                          onClick={() => { setTopic(tp); setCustomTopic(""); }}>
                          {tp}{(modeWaiting[mode] && tp === topic) ? "" : ""}
                        </button>
                      ))}
                    </div>
                    <input value={customTopic} onChange={(e) => setCustomTopic(e.target.value)}
                      placeholder={t.customSkill} maxLength={80} />
                    <input value={requestNote} onChange={(e) => setRequestNote(e.target.value)}
                      placeholder={t.requestNote} maxLength={280} />
                    <div className="field-label">{uiLang === "bn" ? "ভাষা" : "Language"}</div>
                    <div className="segmented">
                      {(["bn", "en", "both"] as LangPref[]).map((l) => (
                        <button key={l} className={lang === l ? "selected" : ""} onClick={() => setLang(l)}>
                          {l === "bn" ? "বাংলা" : l === "en" ? "English" : "Both"}
                        </button>
                      ))}
                    </div>
                    <label className={`confirm-card scope ${bdOnly ? "checked" : ""}`}>
                      <input type="checkbox" checked={bdOnly} onChange={(e) => setBdOnly(e.target.checked)} />
                      <span><Icon name="mapPin" size={15} /> <strong>{t.bdOnly}</strong> <span className="muted">(<Icon name="globe" size={13} /> {t.worldwide} = off)</span></span>
                    </label>
                  </>
                )}
                <div className="age-status">
                  <span><Icon name={ageBand === "18+" ? "check" : "shield"} size={15} /> {ageBand === "18+" ? t.ageAdult : ageBand === "14-17" ? t.ageTeen : t.ageUnknown}</span>
                  <button className="ghost-btn small" onClick={() =>
                    openGate(isPrivateMode(mode) ? "private" : "public")}>{t.changeAge}</button>
                </div>
                {status && <p className="status">{status}</p>}
                {ageBand === "14-17" && isPrivateMode(mode) ? (
                  <>
                    <p className="age-locked-note">{t.lockedBody}</p>
                    <button className="start-btn" onClick={() => openWall()}>
                      <Icon name="heart" size={17} anim="pulse" /> {t.wallInstead}
                    </button>
                  </>
                ) : (
                  <button className="start-btn" disabled={busy === "start"}
                    onClick={() => startRequest()}>
                    {busy === "start" ? <Spinner />
                       : mode === "kindness-wall" ? <><Icon name="heart" size={18} /> {t.wallTitle}</> : <>{t.findBuddy} <Icon name="arrowRight" size={18} anim="nudge" /></>}
                  </button>
                )}
                <p className="start-notify"><Icon name="bell" size={15} anim="ring" /> {t.boardHint}</p>
                <div className="safety-row">
                  <span><Icon name="user" size={14} /> {uiLang === "bn" ? "সম্পূর্ণ অজ্ঞাত" : "Fully anonymous"}</span>
                  <span><Icon name="shield" size={14} /> {uiLang === "bn" ? "ব্যক্তিগত তথ্য ফিল্টার" : "Personal-info filter"}</span>
                  <span><Icon name="flag" size={14} /> {uiLang === "bn" ? "যেকোনো সময় রিপোর্ট ও ব্লক" : "Report & block anytime"}</span>
                  <span><Icon name="message" size={14} /> {uiLang === "bn" ? "সেশন অস্থায়ী" : "Sessions are temporary"}</span>
                </div>
                {identity && <p className="muted small">Your anonymous code: <code>{identity.code}</code></p>}
                <button className="feedback-card" onClick={openFeedback}>
                  <span className="tile-icon ti-feedback"><Icon name="hand" size={22} anim="nudge" /></span>
                  <span><span className="tile-title">{t.feedbackTitle}</span>
                  <span className="tile-meta">{t.feedbackIntro}</span></span>
                  <span className="chev"><Icon name="chevron" size={18} /></span>
                </button>
                <nav className="legal-links">
                  <a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/safety">Safety</a>
                </nav>
              </section>
              </div>
              <div className="sticky-find">
                <div className="sticky-summary"><b>{modeDef[uiLang]}</b><span>{mode === "kindness-wall" ? t.publicBadge : `${customTopic.trim() || topic} · ${modeDef.roles.find((r) => r.id === role)?.[uiLang] || ""}`}</span></div>
                {ageBand === "14-17" && isPrivateMode(mode) ? (
                  <button className="sticky-btn" onClick={() => openWall()}><Icon name="heart" size={19} /> {t.wallTitle}</button>
                ) : (
                  <button className="sticky-btn" disabled={busy === "start"} onClick={() => startRequest()}>
                    {busy === "start" ? <Spinner /> : mode === "kindness-wall" ? <><Icon name="heart" size={19} /> {t.wallTitle}</> : <><Icon name="search" size={19} /> {t.findBuddy}</>}
                  </button>
                )}
              </div>
            </section>
          )}

          {screen === "matching" && (
            <section className="screen">
              <div className="matching">
                <div className="match-stage" aria-hidden="true">
                  <div className="match-rings"><span /><span /><span /></div>
                  <div className="m-orb left"><Icon name="user" size={30} /></div>
                  <div className="m-orb right"><Icon name="smile" size={30} /></div>
                  <div className="match-heart"><Icon name="heart" size={22} anim="pulse" /></div>
                </div>
                <h2>{t.searching}</h2>
                <p className="match-status"><ModeIcon modeId={modeDef.id} size={15} /> {modeDef[uiLang]} · {customTopic.trim() || topic}</p>
                {requestNote && (
                  <div className="match-message"><b>{uiLang === "bn" ? "আপনার বার্তা" : "Your message"}</b>{requestNote}</div>
                )}
                {(() => {
                  const info = matchingInfo;
                  const mDef = modeById(info?.mode || mode) || modeDef;
                  const needed = mDef.roles.find((r) => r.id === info?.neededRole);
                  const codes = info?.notifiedCodes?.length ? info.notifiedCodes : (info?.matchingCodes || []);
                  return (
                    <>
                      <p className="match-status">
                        {t.lookingFor}: {needed ? needed[uiLang] : ""} · {info?.topic || customTopic.trim() || topic}
                      </p>
                      <div className="match-stats">
                        <div className="match-stat"><div className="v">{info ? info.matchingOnline : "…"}</div><div className="k">{t.matchingOnline}</div></div>
                        <div className="match-stat"><div className="v">{info ? info.notified : "…"}</div><div className="k">{t.notifiedBuddies}</div></div>
                      </div>
                      {codes.length > 0 ? (
                        <>
                          <div className="notified-codes">
                            {codes.map((c) => <span key={c} className="notified-chip"><Icon name="bell" size={13} anim="ring" /> {c}</span>)}
                          </div>
                          <p className="muted small">{t.waitingClaim}</p>
                        </>
                      ) : (
                        <p className="muted small">
                          {info?.hint === "self" ? t.hintSelf
                            : info?.hint === "not-available" ? t.hintNotAvailable
                            : t.noMatchingYet}
                        </p>
                      )}
                    </>
                  );
                })()}
                <div className="progress-track" aria-hidden="true"><div /></div>
                <div className="match-meta">
                  <span><Icon name={bdOnly ? "mapPin" : "globe"} size={14} /> {bdOnly ? t.bdOnly : t.worldwide}</span>
                  <span>{lang === "bn" ? "বাংলা" : lang === "en" ? "English" : "বাংলা + English"}</span>
                </div>
                <p className="muted small">{t.strictNote}</p>
                {status && <p className="status">{status}</p>}
                <button className="cancel-btn" onClick={async () => {
                  try {
                    // Known request id first — no sync-then-delete race.
                    let reqId = matchingInfo?.id;
                    if (!reqId) {
                      const d = await api("/api/sync");
                      reqId = d.myRequest?.id;
                    }
                    if (reqId) {
                      const d = await api(`/api/requests/${reqId}`, { method: "DELETE" });
                      if (typeof d.online === "number") {
                        setOnline(d.online); if (typeof d.helpersOnline === "number") setHelpersOnline(d.helpersOnline); if (typeof d.waiting === "number") setWaitingPeople(d.waiting); setBoard(d.board || []);
                        setModeWaiting(d.modeWaiting || {}); setQueueCounts(d.queueCounts || {});
                      }
                    }
                  } catch { /* noop */ }
                  setMatchingInfo(null);
                  setScreen("home");
                  sync();
                }}>{t.cancel}</button>
              </div>
            </section>
          )}

          {screen === "chat" && !session && (
            <section className="screen">
              <div className="ended">
                <div className="big-orb"><BrandMark size={104} /></div>
                <h2>{t.reconnecting}</h2>
                <p>{t.chatGone}</p>
                <button className="start-btn" onClick={() => { dismissEnded(); setScreen("home"); sync(); }}>
                  {t.home}
                </button>
              </div>
            </section>
          )}

          {screen === "chat" && session && (
            <section className="screen chat-card">
              <div className="chat-header">
                <div className={`chat-avatar ${session.peerOnline === false ? "peer-offline" : ""}`}><Icon name="smile" size={24} /></div>
                <div className="chat-who">
                  <div className="chat-name">Buddy {session.peerCode}
                    <span className="topic-tag">{session.friendChat
                      ? <><Icon name="users" size={13} /> {t.friendDiscussion}</>
                      : <><ModeIcon modeId={session.mode} size={13} /> {session.topic}</>}</span>
                  </div>
                  <div className="chat-status"><span className={`live-dot-sm ${session.peerOnline === false ? "offline" : ""}`} />
                    {session.friendChat ? t.friendDiscussion : modeById(session.mode)?.[uiLang]} · {session.peerTyping ? t.typing : session.peerOnline === false ? t.offlineWord : (uiLang === "bn" ? "অনলাইনে" : "online")}
                  </div>
                </div>
                <div className="chat-header-actions">
                  {canUsePrivate(ageBand) && (
                    <button className="meet-btn" onClick={() => { setMeetOpen(true); setMeetError(""); }}>
                      <Icon name="video" size={16} anim="pulse" /> {t.meet}
                    </button>
                  )}
                  <button className="icon-btn" aria-label={t.myFriends}
                    onClick={() => { setModal("friends"); loadFriends(); }}><Icon name="users" size={19} /></button>
                  <button className="icon-btn" aria-label={t.report} onClick={() => setReportOpen(true)}><Icon name="more" size={19} /></button>
                </div>
              </div>

              <div className="chat-chrome">
              <div className="slim-strip">
                {session.friendChat && discussionRemainingMs !== null ? (
                  <span className={`status-chip session-chip ${discussionWarning ? "discussion-warning-chip" : ""}`}>
                    <Icon name="clock" size={14} anim="pulse" /> {fmtMs(discussionRemainingMs)} {t.discussionLeft} · {t.friendDiscussion}
                  </span>
                ) : (
                  <span className="status-chip session-chip"><Icon name="clock" size={14} /> {fmtMs(activeMs)} · {modeById(session.mode)?.[uiLang]}</span>
                )}
                {canUsePrivate(ageBand) && (
                  unlocked && (session.friendState === "dismissed" || session.friendState === "declined") ? (
                    // Quiet option stays after "Not now": tap to add later.
                    <button className="status-chip friend-chip unlocked"
                      disabled={Boolean(busy)}
                      onClick={() => sessionAction("friend", { action: "request" })}>
                      <Icon name="unlock" size={14} anim="nudge" /> {t.addFriend}
                    </button>
                  ) : (
                    <span className={`status-chip friend-chip ${unlocked ? "unlocked" : ""}`}>
                      {session.friendState === "friends" ? <><Icon name="userCheck" size={14} /> {t.friendAdded}</>
                        : session.friendState === "sent" ? <><Spinner /> {t.waitingAccept}</>
                        : unlocked ? <><Icon name="unlock" size={14} /> {t.friendReady}</>
                        : <><Icon name="lock" size={14} /> {t.friendIn} {fmtMs(unlockMs - activeMs)}</>}
                    </span>
                  )
                )}
                <button className="opener-btn" onClick={() => setOpenerOpen(!openerOpen)}><Icon name="spark" size={14} anim="pulse" /> {t.opener}</button>
              </div>
              <div className="friend-track"><div style={{ width: `${Math.min(100, (activeMs / unlockMs) * 100)}%` }} /></div>
              </div>
              {discussionWarning && (
                <p className="discussion-warning" role="alert"><Icon name="alert" size={15} /> {t.discussionWarning}</p>
              )}
              {openerOpen && (
                <div className="opener-panel">
                  <p>{opener}</p>
                  <div className="row">
                    <button className="primary-btn small" onClick={() => { sendMessage("text", opener); setOpenerOpen(false); }}>{t.send}</button>
                    <button className="ghost-btn" aria-label="Next opener" onClick={() => setOpenerIdx(openerIdx + 1)}><Icon name="refresh" size={16} anim="nudge" /></button>
                    <button className="ghost-btn" aria-label={t.close} onClick={() => setOpenerOpen(false)}><Icon name="close" size={16} /></button>
                  </div>
                </div>
              )}
              {session.peerOnline === false && !session.ended && (
                <p className="offline-banner" role="status"><Icon name="moon" size={15} anim="float" /> {t.buddyOfflineBanner}</p>
              )}
              {status && status !== t.buddyOffline && status !== t.inviteSent && (
                <p className="status">{status}</p>
              )}

              <div className="messages">
                {messages.map((m) => {
                  const mine = m.from === identity?.id;
                  const gif = m.kind === "gif" ? BANGLA_GIFS.find((g) => g.id === m.text) : undefined;
                  const sticker = m.kind === "sticker" ? STICKERS.find((s) => s.id === m.text) : undefined;
                  return (
                    <div key={m.id} className={`bubble-row ${mine ? "mine" : "theirs"}`}>
                      <div className={`bubble ${gif ? "gif-bubble" : ""} ${m.text.length <= 2 && m.kind === "text" ? "lone-emoji" : ""}`}>
                        {gif && (
                          <>
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={gif.url} alt={gif.caption} loading="lazy" />
                            <span className="gif-caption">{gif.caption} <em>{gif.tag}</em></span>
                          </>
                        )}
                        {sticker && <span className={`media-emoji ${sticker.anim}`}>{sticker.emoji}<small>{sticker.label}</small></span>}
                        {m.kind === "meet" && (
                          <span className="meet-card">
                            <span className="meet-ico"><Icon name="video" size={20} /></span>
                            <strong>{t.meetInvite}</strong>
                            {m.text !== "new" ? (
                            <a className="primary-btn small" target="_blank" rel="noreferrer" href={m.text}>
                              <Icon name="video" size={15} /> {t.joinMeet}
                            </a>) : (
                            <span className="muted small">{t.meetStep}</span>)}
                            {m.text !== "new" && (
                              <button className="ghost-btn" onClick={() => {
                                navigator.clipboard?.writeText(m.text).catch(() => undefined);
                                setStatus(t.copied);
                              }}>{t.copyLink}</button>
                            )}
                          </span>
                        )}
                        {m.kind === "text" && m.text}
                        {(() => {
                          const counts = new Map<string, number>();
                          for (const e of Object.values(m.reactions || {})) counts.set(e, (counts.get(e) || 0) + 1);
                          if (!counts.size && m.reaction) counts.set(m.reaction, 1);
                          if (!counts.size) return null;
                          return (
                            <span className="reaction-badge">
                              {[...counts.entries()].map(([e, n]) => `${e}${n > 1 ? ` ${n}` : ""}`).join(" ")}
                            </span>
                          );
                        })()}
                        {mine && session.peerSeenAt >= m.at && <span className="seen"><Icon name="check" size={12} /><Icon name="check" size={12} /> Seen</span>}
                      </div>
                      <button className={`react-btn ${identity && m.reactions?.[identity.id] ? "reacted" : ""}`}
                        aria-label={t.reactTitle} title={t.reactTitle}
                        onClick={() => { setReactFor(m.id); setReactSearch(""); setReactVisible(240); }}>
                        {(identity && m.reactions?.[identity.id]) || <Icon name="smile" size={17} anim="nudge" />}
                      </button>
                    </div>
                  );
                })}
                {session.peerTyping && <p className="typing">{t.typing}</p>}
                <div ref={messagesEndRef} />
              </div>

              {canUsePrivate(ageBand) && unlocked && session.friendState === "none" && (
                <div className="friend-card">
                  <p>{t.friendPrompt}</p>
                  <div className="row">
                    <button className="primary-btn small" disabled={Boolean(busy)}
                      onClick={() => sessionAction("friend", { action: "request" })}>
                      {busy === "friend:request" ? <Spinner /> : t.addFriend}
                    </button>
                    <button className="ghost-btn" onClick={() => {
                      // Persisted server-side per session: never re-pops
                      // on the next poll or reload. Chip keeps the option.
                      setSession({ ...session, friendState: "dismissed" });
                      void sessionAction("friend", { action: "dismiss" });
                    }}>{t.dismiss}</button>
                  </div>
                </div>
              )}
              {canUsePrivate(ageBand) && session.friendState === "sent" && <div className="friend-card"><p>{t.waitingAccept}</p></div>}
              {canUsePrivate(ageBand) && session.friendState === "incoming" && (
                <div className="friend-card">
                  <p>{t.friendPrompt}</p>
                  <div className="row">
                    <button className="primary-btn small" disabled={Boolean(busy)}
                      onClick={() => sessionAction("friend", { action: "accept" })}>
                      {busy === "friend:accept" ? <Spinner /> : t.addFriend}
                    </button>
                    <button className="ghost-btn"
                      onClick={() => sessionAction("friend", { action: "decline" })}>{t.dismiss}</button>
                  </div>
                </div>
              )}

              {reactFor && (
                <div className="react-backdrop" onClick={() => setReactFor(null)}>
                  <div className="react-picker" role="dialog" aria-label={t.reactTitle}
                    onClick={(e) => e.stopPropagation()}>
                    <div className="react-head">
                      <strong>{t.reactTitle}</strong>
                      <button className="tray-close" aria-label={t.close} onClick={() => setReactFor(null)}>
                        <Icon name="close" size={15} /> {t.close}
                      </button>
                    </div>
                    <div className="react-quick">
                      {QUICK_REACTIONS.map((e) => (
                        <button key={e} className="react-quick-btn" aria-label={e}
                          onClick={() => chooseReaction(reactFor, e)}>{e}</button>
                      ))}
                    </div>
                    <div className="tray-search">
                      <input value={reactSearch} autoFocus
                        onChange={(e) => { setReactSearch(e.target.value); setReactVisible(240); }}
                        placeholder={t.searchEmoji} />
                    </div>
                    {!reactSearch.trim() && (
                      <div className="react-groups">
                        {emojiGroups.map((g, i) => (
                          <button key={g.name} className={i === reactGroup ? "selected" : ""}
                            onClick={() => { setReactGroup(i); setReactVisible(240); }}>
                            {g.emojis[0]?.[0]} {g.name.split(" &")[0]}
                          </button>
                        ))}
                      </div>
                    )}
                    {(() => {
                      const q = reactSearch.trim().toLowerCase();
                      const all = q
                        ? emojiGroups.flatMap((g) => g.emojis).filter(([, name]) => name.includes(q))
                        : (emojiGroups[reactGroup]?.emojis || []);
                      const shown = all.slice(0, reactVisible);
                      return (
                        <>
                          <div className="react-grid">
                            {shown.map(([e, name]) => (
                              <button key={`${e}-${name}`} className="tray-emoji" title={name} aria-label={name}
                                onClick={() => chooseReaction(reactFor, e)}>{e}</button>
                            ))}
                            {!emojiGroups.length && <p className="muted small">…</p>}
                          </div>
                          {all.length > shown.length && (
                            <button className="ghost-btn react-more"
                              onClick={() => setReactVisible((v) => v + 240)}>
                              {t.showMore} ({all.length - shown.length})
                            </button>
                          )}
                        </>
                      );
                    })()}
                  </div>
                </div>
              )}

              {tray && (
                <div className="tray">
                  <div className="tray-head">
                    <div className="tray-tabs">
                      {(["emoji", "gif", "sticker"] as const).map((tab) => (
                        <button key={tab} className={tray === tab ? "selected" : ""} onClick={() => setTray(tab)}>
                          {tab === "emoji" ? <><Icon name="smile" size={15} /> Emoji</> : tab === "gif" ? "GIF" : "Stickers"}
                        </button>
                      ))}
                    </div>
                    <button className="tray-close" aria-label={t.close} onClick={() => setTray(null)}>
                      <Icon name="close" size={15} /> {t.close}
                    </button>
                  </div>
                  <div className="tray-search">
                    <input value={traySearch} onChange={(e) => setTraySearch(e.target.value)}
                      placeholder={tray === "gif" ? t.searchGifs : "Search"} />
                  </div>
                  {tray === "gif" && <div className="tray-body" style={{ paddingBottom: 0 }}><div className="tray-group"><Icon name="film" size={15} /> {t.banglaGifs}<span className="count-pill">{filteredGifs.length}</span></div></div>}
                  <div className="tray-body"><div className={tray === "gif" ? "gif-grid" : tray === "sticker" ? "sticker-grid" : "tray-grid"}>
                    {tray === "emoji" && EMOJIS.map((e) => (
                      <button key={e} className="tray-emoji" onClick={() => setInput(input + e)}>{e}</button>
                    ))}
                    {tray === "gif" && filteredGifs.map((g) => (
                      <button key={g.id} className="gif-card" title={`${g.caption} · ${g.tag}`}
                        onClick={() => { sendMessage("gif", g.id); setTray(null); }}>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={g.url} alt={g.caption} loading="lazy" />
                        <span>{g.caption} <em>{g.tag}</em></span>
                      </button>
                    ))}
                    {tray === "sticker" && STICKERS.map((s) => (
                      <button key={s.id} className={`tray-card ${s.anim}`}
                        onClick={() => { sendMessage("sticker", s.id); setTray(null); }}>
                        <span>{s.emoji}</span><small>{s.label}</small>
                      </button>
                    ))}
                  </div></div>
                </div>
              )}

              <div className="composer-wrap">
              <div className="chat-actions">
                {!session.friendChat && (
                  <button className="next-btn" disabled={Boolean(busy)}
                    onClick={() => endChat(true)}>{busy ? <Spinner /> : <>{t.next} <Icon name="skip" size={15} /></>}</button>
                )}
                <button className="danger" disabled={Boolean(busy)} onClick={() => endChat(false)}>
                  {busy === "end:" ? <Spinner /> : session.friendChat ? t.endDiscussion : t.end}
                </button>
              </div>

              <form className="composer" onSubmit={(e) => { e.preventDefault(); sendMessage("text", input); }}>
                <button type="button" className={`expr-btn ${tray ? "open" : ""}`} aria-label="Emoji / GIF tray"
                  onClick={() => setTray(tray ? null : "emoji")}>
                  {tray ? <Icon name="close" size={20} /> : <Icon name="smile" size={21} anim="nudge" />}
                </button>
                <input value={input} onChange={(e) => onInputChange(e.target.value)}
                  placeholder={t.placeholder} maxLength={1000} />
                <button type="submit" className="send-btn" aria-label={t.send}><Icon name="send" size={19} anim="nudge" /></button>
              </form>
              </div>
            </section>
          )}

          {screen === "ended" && (
            <section className="screen">
              <div className="ended">
                <div className="big-orb"><BrandMark size={104} /></div>
                {session?.endReason === "time_expired" ? (
                  <>
                    <h2>{t.discussionEndedTitle}</h2>
                    <p>{t.discussionEndedBody}</p>
                    <button className="start-btn" onClick={() => { dismissEnded(); setModal("friends"); loadFriends(); }}>
                      <Icon name="users" size={17} /> {t.inviteAgain}
                    </button>
                  </>
                ) : (
                  <>
                    <h2>{t.ended}</h2>
                    <p>{uiLang === "bn" ? "চ্যাটটি মুছে গেছে। আরেকজন বন্ধুর সাথে নতুন করে শুরু করুন।" : "That chat is gone, as it should be. Start fresh with another buddy."}</p>
                    <button className="start-btn" onClick={() => { dismissEnded(); startRequest(); }}>{t.again} <Icon name="arrowRight" size={17} /></button>
                  </>
                )}
                <button className="cancel-btn" onClick={() => { dismissEnded(); setScreen("home"); }}>{t.home}</button>
              </div>
            </section>
          )}

          {screen === "wall" && (
            <section className="screen">
              <div className="wall-scroll">
              <div className="row space-between">
                <h2><Icon name="heart" size={22} anim="pulse" /> {t.wallTitle}</h2>
                <button className="ghost-btn" onClick={() => setScreen("home")}><Icon name="close" size={15} /> {t.close}</button>
              </div>
              <div className="wall-compose">
              <form className="row" onSubmit={(e) => { e.preventDefault(); submitWallPost(); }}>
                <input value={wallText} onChange={(e) => setWallText(e.target.value)}
                  placeholder={t.wallPlaceholder} maxLength={500} />
                <button className="primary-btn small" type="submit">{t.post}</button>
              </form>
              </div>
              {status && <p className="status">{status}</p>}
              {wallPosts.map((p) => (
                <article key={p.id} className="wall-post">
                  <p>{p.text}</p>
                  <div className="muted small">— {p.authorCode} · {new Date(p.at).toLocaleString()}</div>
                  {p.replies.map((r) => (
                    <div key={r.id} className="wall-reply"><Icon name="message" size={13} /> {r.text} <span className="muted small">— {r.authorCode}</span></div>
                  ))}
                  <form className="row" onSubmit={(e) => { e.preventDefault(); submitWallReply(p.id); }}>
                    <input value={replyText[p.id] || ""}
                      onChange={(e) => setReplyText({ ...replyText, [p.id]: e.target.value })}
                      placeholder={t.replyPlaceholder} maxLength={500} />
                    <button className="ghost-btn" type="submit">{t.reply}</button>
                  </form>
                </article>
              ))}
              </div>
            </section>
          )}
        </main>

        {ADS_ENABLED && (
        <aside className="ad-rail ad-right" aria-label={t.sampleAd}>
          <div className="sample-ad ad-tech">
            <span className="sample-label">{t.sampleAd}</span>
            <div className="ad-brand"><span className="ad-logo">🎧</span> EchoBeat</div>
            <h3 className="ad-headline">Feel every<br />beat.</h3>
            <p className="ad-sub">Wireless headphones with deep bass and all-day battery.</p>
            <div className="ad-visual">
              <svg className="ad-headphones" viewBox="0 0 200 172" role="img" aria-label="EchoBeat headphones">
                <defs>
                  <linearGradient id="cup" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#67e8f9" /><stop offset=".55" stopColor="#818cf8" /><stop offset="1" stopColor="#e879f9" />
                  </linearGradient>
                </defs>
                <path d="M32 132 V92 a68 68 0 0 1 136 0 v40" fill="none" stroke="#fff" strokeWidth="15" strokeLinecap="round" />
                <path d="M32 132 V92 a68 68 0 0 1 136 0 v40" fill="none" stroke="#67e8f9" strokeWidth="4" strokeDasharray="8 9" strokeLinecap="round" />
                <rect x="12" y="112" width="42" height="56" rx="19" fill="url(#cup)" />
                <rect x="146" y="112" width="42" height="56" rx="19" fill="url(#cup)" />
              </svg>
              <span className="ad-orbit o1">🎵</span><span className="ad-orbit o2">🎶</span>
            </div>
            <div className="ad-eq" aria-hidden="true"><span /><span /><span /><span /><span /><span /></div>
            <div className="ad-chips"><span>🔊 Deep bass</span><span>🔋 Long battery</span></div>
            <div className="ad-cta">Shop the sound →</div>
            <div className="ad-foot">EchoBeat · Sample creative</div>
          </div>
        </aside>
        )}
      </div>

      {/* ------------------------------------------------ modals */}
      {modal && (
        <div className="modal-backdrop" onClick={() => setModal(null)}>
          <div className="modal wide" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-grab" aria-hidden="true" />
            <div className="modal-top">
              <h3>
                {modal === "board" && <><Icon name="clipboard" size={19} /> {t.liveBoard}</>}
                {modal === "skills" && <><Icon name="tool" size={19} /> {t.mySkills}</>}
                {modal === "mode" && <><ModeIcon modeId={modeDef.id} size={19} /> {t.mode}</>}
                {modal === "friends" && <><Icon name="users" size={19} /> {t.myFriends}</>}
              </h3>
              <button className="modal-close" aria-label={t.close} onClick={() => setModal(null)}><Icon name="close" size={18} /></button>
            </div>

            {modal === "board" && (
              <>
                <p className="muted small">{t.boardHint}</p>
                <p className="muted small">{t.boardCountHint}</p>
                <input className="board-search" value={boardSearch} onChange={(e) => setBoardSearch(e.target.value)}
                  placeholder={t.searchSkills} />
                <div className="board-filters">
                  <button className={boardModeFilter === "all" ? "on" : ""} onClick={() => setBoardModeFilter("all")}>
                    {uiLang === "bn" ? "সব মোড" : "All modes"}
                  </button>
                  {MODES.filter((m) => m.id !== "kindness-wall").map((m) => (
                    <button key={m.id} className={boardModeFilter === m.id ? "on" : ""}
                      onClick={() => setBoardModeFilter(m.id)}><ModeIcon modeId={m.id} size={14} /> {m[uiLang]}</button>
                  ))}
                </div>
                <div className="board-list">
                  {filteredBoard.map((b) => (
                    <div key={b.skill} className="board-entry">
                      <button className="board-row"
                        onClick={() => {
                          const m = MODES.find((mm) =>
                            mm.id !== "kindness-wall" &&
                            mm.topics.some((tp) => normalizeTopic(tp) === normalizeTopic(b.skill))) || modeDef;
                          setMode(m.id); setRole(m.roles[0].id); setTopic(b.skill); setCustomTopic("");
                          startRequest({ mode: m.id, role: m.roles[0].id, topic: b.skill });
                        }}>
                        <span className="b-icon"><Icon name="spark" size={18} anim="pulse" /></span>
                        <span><span className="b-name">{b.skill}</span>
                        <span className="b-meta"><span className="on"><span className="live-dot-sm" /> {b.online} {t.helpersOnline}</span> · <span className="wait"><Icon name="clock" size={12} /> {b.waiting} {t.awaiting}</span>{(b.listed || 0) > 0 && <> · <span className="wait"><span className="live-dot-sm offline" /> {b.listed} {t.listedNotAvail}</span></>}</span></span>
                        <span className="board-verb"><Icon name="lock" size={12} /> {t.privateBadge}</span>
                      </button>
                      {(b.friends || []).map((bf) => (
                        <div key={bf.friendId} className="board-friend-row">
                          <span className="friend-badge"><Icon name="userCheck" size={13} /> {t.friendBadge}</span>
                          <span className="board-friend-code">{bf.code}</span>
                          {/* Already friends: direct Invite only, no
                              friend-request option. */}
                          <button className={`ghost-btn invite-btn ${inviteStates[bf.friendId] || ""}`}
                            disabled={Boolean(inviteStates[bf.friendId])}
                            onClick={() => inviteFriend(bf.friendId)}>
                            {inviteStates[bf.friendId] === "inviting" ? t.inviting
                              : inviteStates[bf.friendId] === "sent" ? <><Icon name="check" size={14} /> {t.invitationSent}</>
                              : <><Icon name="send" size={14} /> {t.invite}</>}
                          </button>
                        </div>
                      ))}
                    </div>
                  ))}
                  {filteredBoard.length === 0 && <p className="muted">—</p>}
                </div>
              </>
            )}

            {modal === "skills" && !canUsePrivate(ageBand) && (
              <div className="age-locked">
                <h4>{t.lockedTitle}</h4>
                <p>{t.lockedBody}</p>
                <button className="primary-btn small" onClick={() =>
                  openGate("private", () => setModal("skills"))}>{t.ageTitle}</button>
                <button className="ghost-btn" onClick={() => { setModal(null); openWall(); }}>
                  <Icon name="heart" size={17} anim="pulse" /> {t.wallInstead}
                </button>
              </div>
            )}
            {modal === "skills" && canUsePrivate(ageBand) && (
              <>
                <p className="muted small">{t.skillsHint}</p>
                {skills.length > 0 && !available && (
                  <p className="status"><Icon name="alert" size={15} /> {t.listedNotAvailable}</p>
                )}
                <label className={`avail-toggle ${available ? "on" : ""}`}>
                  <input type="checkbox" checked={available}
                    onChange={(e) => saveSkills(skills, e.target.checked)} />
                  <span><strong>{t.available}</strong></span>
                </label>
                <div className="chip-grid">
                  {PRESET_SKILLS.map((sk) => (
                    <button key={sk}
                      className={`chip ${skills.some((s) => normalizeTopic(s) === normalizeTopic(sk)) ? "selected" : ""}`}
                      onClick={() => {
                        const has = skills.some((s) => normalizeTopic(s) === normalizeTopic(sk));
                        saveSkills(
                          has ? skills.filter((s) => normalizeTopic(s) !== normalizeTopic(sk)) : [...skills, sk],
                          has ? available : true,
                        );
                      }}>
                      {sk}
                    </button>
                  ))}
                </div>
                <form className="row" onSubmit={(e) => {
                  e.preventDefault();
                  const v = customSkill.trim();
                  if (v) saveSkills([...skills, v], true);
                  setCustomSkill("");
                }}>
                  <input value={customSkill} onChange={(e) => setCustomSkill(e.target.value)}
                    placeholder={t.customSkill} maxLength={60} />
                  <button className="primary-btn small" type="submit">{t.add}</button>
                </form>
                {skills.filter((s) => !PRESET_SKILLS.includes(s)).length > 0 && (
                  <div className="chip-grid">
                    {skills.filter((s) => !PRESET_SKILLS.includes(s)).map((sk) => (
                      <button key={sk} className="chip selected"
                        onClick={() => saveSkills(skills.filter((s) => s !== sk), available)}>
                        {sk} <Icon name="close" size={13} />
                      </button>
                    ))}
                  </div>
                )}
                <div className="modal-footer">
                  <button className="primary-btn" onClick={() => {
                    saveSkills(skills, available);
                    setModal(null);
                  }}><Icon name="check" size={16} /> {t.done}</button>
                </div>
              </>
            )}

            {modal === "mode" && (
              <div className="mode-grid">
                {MODES.map((m) => (
                  <button key={m.id} className={`mode-card ${mode === m.id ? "selected" : ""}`}
                    onClick={() => {
                      const select = () => {
                        setMode(m.id); setRole(m.roles[0].id); setTopic(m.topics[0]); setCustomTopic("");
                        setModal(null);
                        if (m.id === "kindness-wall") openWall();
                      };
                      if (isPrivateMode(m.id) && !canUsePrivate(ageBandRef.current)) {
                        setMode(m.id); setRole(m.roles[0].id); setTopic(m.topics[0]); setCustomTopic("");
                        openGate("private", select);
                      } else select();
                    }}>
                    <span className={`queue-badge mode-queue ${modeWaiting[m.id] ? "" : "zero"}`}
                      title={`${modeWaiting[m.id] || 0} ${t.findingNow}`}
                      aria-label={`${modeWaiting[m.id] || 0} ${t.findingNow}`}>{modeWaiting[m.id] || 0}</span>
                    <span className={`phase-badge phase-${m.phase}`}>{phaseLabel(m.phase)}</span>
                    <span className="age-badge"><Icon name={isPrivateMode(m.id) ? "lock" : "globe"} size={12} /> {isPrivateMode(m.id) ? t.privateBadge : t.publicBadge}</span>
                    <span className="mi"><ModeIcon modeId={m.id} size={26} /></span>
                    <span className="mn">{m[uiLang]}</span>
                    <span className="md">{uiLang === "bn" ? m.taglineBn : m.taglineEn}</span>
                    {modeWaiting[m.id] ? <span className="mode-live"><span className="live-dot-sm" /> <span><Icon name="clock" size={12} /> {modeWaiting[m.id]} {t.waiting}</span></span> : null}
                  </button>
                ))}
              </div>
            )}

            {modal === "friends" && !canUsePrivate(ageBand) && (
              <div className="age-locked">
                <h4>{t.lockedTitle}</h4>
                <p>{t.lockedBody}</p>
                <button className="primary-btn small" onClick={() =>
                  openGate("private", () => { setModal("friends"); loadFriends(); })}>{t.ageTitle}</button>
                <button className="ghost-btn" onClick={() => { setModal(null); openWall(); }}>
                  <Icon name="heart" size={17} anim="pulse" /> {t.wallInstead}
                </button>
              </div>
            )}
            {modal === "friends" && canUsePrivate(ageBand) && (
              <>
                <p className="muted small friends-how"><Icon name="users" size={14} /> {t.friendsHow}</p>
                {identity && <p className="muted small">{uiLang === "bn" ? "আপনার বন্ধু কোড" : "Your buddy code"}: <code>{identity.code}</code></p>}
                {friends.length === 0 && <p className="muted">{t.noFriends}</p>}
                {friends.map((f) => (
                  <div key={f.friendId} className="friend-row">
                    <div>
                      <strong>{f.nickname || f.friendCode}</strong>
                      <div className="muted small">
                        <><span className={`live-dot-sm ${f.online ? "" : "offline"}`} /> {f.online ? "Online" : "Offline"}</> · {f.friendCode} · {modeById(f.metMode)?.[uiLang] || f.metMode} · {f.metTopic}
                      </div>
                    </div>
                    <button className={`ghost-btn invite-btn ${inviteStates[f.friendId] || ""}`}
                      disabled={Boolean(inviteStates[f.friendId])}
                      onClick={() => inviteFriend(f.friendId)}>{inviteStates[f.friendId] === "inviting" ? t.inviting
                        : inviteStates[f.friendId] === "sent" ? <><Icon name="check" size={14} /> {t.invitationSent}</>
                        : <><Icon name="send" size={14} /> {t.invite}</>}</button>
                    <button className="ghost-btn" onClick={async () => {
                      const nickname = window.prompt(t.nickname, f.nickname || "");
                      if (nickname === null) return;
                      await api("/api/friends/nickname", {
                        method: "POST", body: JSON.stringify({ friendId: f.friendId, nickname }),
                      });
                      loadFriends();
                    }} aria-label={t.nickname}><Icon name="edit" size={15} /></button>
                    <button className="ghost-btn danger" onClick={async () => {
                      await api("/api/friends", {
                        method: "DELETE", body: JSON.stringify({ friendId: f.friendId }),
                      });
                      loadFriends();
                    }}>{t.remove}</button>
                  </div>
                ))}
              </>
            )}
          </div>
        </div>
      )}

      {thankYou !== null && (
        <div className="modal-backdrop" onClick={() => setThankYou(null)}>
          <div className="modal center" onClick={(e) => e.stopPropagation()}>
            <div className="big-emoji"><Icon name="heart" size={52} anim="pulse" /></div>
            <h3>{t.thankYouTitle}</h3>
            <p>{t.thankYouBody}</p>
            <button className="primary-btn small" onClick={() => setThankYou(null)}>OK</button>
          </div>
        </div>
      )}

      {inviteFrom && canUsePrivate(ageBand) && (
        <div className="modal-backdrop">
          <div className="modal center">
            <p><Icon name="users" size={16} /> <strong>{inviteFrom.fromCode}</strong> {t.inviteFrom}</p>
            <div className="row center-row">
              <button className="primary-btn small" onClick={async () => {
                try {
                  const d = await api("/api/friends/invite-accept", {
                    method: "POST", body: JSON.stringify({ fromId: inviteFrom.fromId }),
                  });
                  sessionIdRef.current = d.sessionId;
                  setInviteFrom(null); setMessages([]); setScreen("chat"); sync();
                } catch {
                  // Expired/consumed invite: close the popup kindly instead
                  // of leaving it stuck on screen.
                  setInviteFrom(null); setStatus(t.inviteExpired);
                }
              }}>{t.accept}</button>
              <button className="ghost-btn" onClick={() => setInviteFrom(null)}>{t.dismiss}</button>
            </div>
          </div>
        </div>
      )}

      {meetOpen && (
        <div className="modal-backdrop" onClick={() => setMeetOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-grab" aria-hidden="true" />
            <div className="modal-top">
              <h3><Icon name="video" size={19} /> {t.meet}</h3>
              <button className="modal-close" aria-label={t.close} onClick={() => setMeetOpen(false)}><Icon name="close" size={18} /></button>
            </div>
            <p className="muted small"><Icon name="alert" size={14} /> {t.meetWarn}</p>
            <p className="muted small">{t.meetShared}</p>
            {((session?.meetLink?.startsWith("https://meet.jit.si/") ? session.meetLink : undefined) || messages.find((m) => m.kind === "meet" && m.text.startsWith("https://meet.jit.si/"))?.text) ? (
              <>
                <a className="primary-btn" target="_blank" rel="noreferrer"
                  href={(session?.meetLink?.startsWith("https://meet.jit.si/") ? session.meetLink : undefined) || messages.find((m) => m.kind === "meet" && m.text.startsWith("https://meet.jit.si/"))!.text}>
                  <Icon name="video" size={16} /> {t.joinMeet}
                </a>
                <button className="ghost-btn" onClick={() => {
                  navigator.clipboard?.writeText((session?.meetLink?.startsWith("https://meet.jit.si/") ? session.meetLink : undefined) || messages.find((m) => m.kind === "meet" && m.text.startsWith("https://meet.jit.si/"))!.text).catch(() => undefined);
                  setStatus(t.copied);
                }}>{t.copyLink}</button>
              </>
            ) : (
            <>
            <p className="muted small">{t.meetStep}</p>
            <button className="primary-btn meet-send-btn" disabled={meetBusy} onClick={sendMeet}>
              <Icon name="video" size={16} /> {meetBusy ? t.meetCreating : t.sendLink}
            </button>
            </>)}
            {meetError && <p className="status">{meetError}</p>}
          </div>
        </div>
      )}

      {gatePurpose && (
        <div className="modal-backdrop age-gate-backdrop" onClick={() => setGatePurpose(null)}>
          <div className="modal age-gate" role="dialog" aria-modal="true" aria-label={t.ageTitle}
            onClick={(e) => e.stopPropagation()}>
            <div className="sheet-grab" aria-hidden="true" />
            <div className="modal-top">
              <h3><Icon name="shield" size={19} /> {t.ageTitle}</h3>
              <button className="modal-close" aria-label={t.close}
                onClick={() => setGatePurpose(null)}><Icon name="close" size={18} /></button>
            </div>
            <p className="muted small">{t.ageNote}</p>
            <div className="age-choices" role="group" aria-label={t.ageTitle}>
              <button className={`age-choice ${gateBand === "14-17" ? "selected" : ""}`}
                onClick={() => setGateBand("14-17")}><Icon name="heart" size={16} /> {t.age14}</button>
              <button className={`age-choice ${gateBand === "18+" ? "selected" : ""}`}
                onClick={() => setGateBand("18+")}><Icon name="lock" size={16} /> {t.age18}</button>
            </div>
            <label className={`confirm-card ${gateRules ? "checked" : ""}`}>
              <input type="checkbox" checked={gateRules}
                onChange={(e) => setGateRules(e.target.checked)} />
              <span>{t.age}</span>
            </label>
            {gatePurpose === "private" && gateBand === "14-17" ? (
              <div className="age-locked">
                <h4>{t.lockedTitle}</h4>
                <p>{t.lockedBody}</p>
                <button className="primary-btn" onClick={async () => {
                  try {
                    await confirmAge("14-17", gateRules);
                    setGatePurpose(null); setModal(null); openWall();
                  } catch (err) {
                    setStatus(err instanceof Error ? err.message : SESSION_START_ERROR);
                  }
                }}><Icon name="heart" size={17} anim="pulse" /> {t.wallInstead}</button>
              </div>
            ) : (
              <button className="primary-btn" disabled={!gateBand || !gateRules}
                onClick={async () => {
                  if (!gateBand) return;
                  try {
                    await confirmAge(gateBand, gateRules);
                    const pending = pendingGateRef.current;
                    pendingGateRef.current = null;
                    setGatePurpose(null);
                    if (pending) pending();
                  } catch (err) {
                    setStatus(err instanceof Error ? err.message : "Age confirmation failed.");
                  }
                }}>{t.continueBtn} <Icon name="arrowRight" size={16} /></button>
            )}
          </div>
        </div>
      )}

      {feedbackOpen && (
        <div className="modal-backdrop" onClick={() => setFeedbackOpen(false)}>
          <div className="modal feedback-modal" role="dialog" aria-modal="true" aria-label={t.feedbackTitle}
            onClick={(e) => e.stopPropagation()}>
            <div className="sheet-grab" aria-hidden="true" />
            <div className="modal-top"><h3><Icon name="hand" size={19} /> {t.feedbackTitle}</h3>
              <button className="modal-close" aria-label={t.close} onClick={() => setFeedbackOpen(false)}><Icon name="close" size={18} /></button></div>
            {feedbackState === "sent" ? (
              <div className="feedback-thanks">
                <span className="feedback-thanks-icon"><Icon name="check" size={26} /></span>
                <h4>{t.feedbackThanksTitle}</h4>
                <p>{t.feedbackThanksBody}</p>
                <button className="start-btn" onClick={() => setFeedbackOpen(false)}>{t.done}</button>
              </div>
            ) : (
              <>
                <p className="feedback-intro">{t.feedbackIntro}</p>
                <div className="feedback-cats" role="radiogroup" aria-label={t.feedbackTitle}>
                  {([["bug", t.feedbackCatBug], ["stuck", t.feedbackCatStuck],
                     ["question", t.feedbackCatQuestion], ["suggestion", t.feedbackCatSuggestion]] as const).map(([id, label]) => (
                    <button key={id} role="radio" aria-checked={feedbackCat === id}
                      className={`chip ${feedbackCat === id ? "selected" : ""}`}
                      onClick={() => setFeedbackCat(id)}>{label}</button>
                  ))}
                </div>
                <label className="feedback-label" htmlFor="fb-message">{t.feedbackMessage}</label>
                <textarea id="fb-message" required aria-required="true" className="feedback-textarea" value={feedbackMsg}
                  onChange={(e) => setFeedbackMsg(e.target.value)} placeholder={t.feedbackMessagePh}
                  maxLength={2000} rows={5} />
                <label className="feedback-label" htmlFor="fb-name">{t.feedbackName}</label>
                <input id="fb-name" required aria-required="true" autoComplete="name" value={feedbackName} onChange={(e) => setFeedbackName(e.target.value)} maxLength={80} />
                {feedbackTried && feedbackName.trim().length < 2 && <p className="feedback-field-error" role="alert">{t.feedbackNeedName}</p>}
                <label className="feedback-label" htmlFor="fb-email">{t.feedbackEmail}</label>
                <input id="fb-email" type="email" required aria-required="true" value={feedbackEmail}
                  onChange={(e) => setFeedbackEmail(e.target.value)} maxLength={254}
                  placeholder="you@example.com" autoComplete="email" />
                {feedbackTried && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(feedbackEmail.trim()) && <p className="feedback-field-error" role="alert">{t.feedbackNeedEmail}</p>}
                <input className="feedback-honeypot" tabIndex={-1} autoComplete="off" aria-hidden="true"
                  value={feedbackHoneypot} onChange={(e) => setFeedbackHoneypot(e.target.value)} />
                {feedbackState === "error" && (
                  <p className="feedback-error" role="alert">{feedbackError}{" "}
                    <a href="mailto:unknownbuddies.parent@gmail.com">unknownbuddies.parent@gmail.com</a></p>
                )}
                <button className="start-btn" disabled={feedbackState === "sending"}
                  onClick={submitFeedback}>
                  {feedbackState === "sending" ? <><Spinner /> {t.feedbackSending}</>
                    : <><Icon name="send" size={17} /> {t.feedbackSend}</>}
                </button>
                <p className="feedback-direct">{t.feedbackDirect}{" "}
                  <a href="mailto:unknownbuddies.parent@gmail.com">unknownbuddies.parent@gmail.com</a></p>
              </>
            )}
          </div>
        </div>
      )}

      {reportOpen && session && (
        <div className="modal-backdrop" onClick={() => setReportOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="sheet-grab" aria-hidden="true" />
            <div className="modal-top"><h3><Icon name="flag" size={19} /> {t.report}</h3>
              <button className="modal-close" aria-label={t.close} onClick={() => setReportOpen(false)}><Icon name="close" size={18} /></button></div>
            {["harassment", "sexual", "spam", "personal-info", "threats", "suspected-minor", "self-harm", "other"].map((r) => (
              <button key={r} className="report-reason" onClick={async () => {
                await api("/api/report", {
                  method: "POST", body: JSON.stringify({ sessionId: session.id, reason: r }),
                }).catch(() => undefined);
                setReportOpen(false);
                sessionIdRef.current = null; setScreen("ended");
              }}>{r}</button>
            ))}
            <button className="ghost-btn" onClick={() => setReportOpen(false)}>{t.cancel}</button>
          </div>
        </div>
      )}
    </div>
  );
}
