"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  MODES, PRESET_SKILLS, modeById, normalizeTopic,
  type LangPref, type UiLang,
} from "@shared/constants";
import { BANGLA_GIFS, EMOJIS, ICEBREAKERS, STICKERS, parseMeetLink } from "@shared/content";
import { filterPersonalInfo } from "@shared/filter";

type Screen = "home" | "matching" | "chat" | "ended" | "wall";
type Modal = "board" | "skills" | "mode" | "friends" | null;
type Tray = "emoji" | "gif" | "sticker" | null;

interface Identity { id: string; token: string; code: string }
interface BoardSkill { skill: string; online: number; waiting: number; modes: string[] }
interface ChatMsg { id: string; sessionId: string; from: string; kind: string; text: string; at: number; reaction?: string }
interface SessionView {
  id: string; mode: string; topic: string; peerId: string; peerCode: string;
  ended: boolean; endedByMe: boolean; activeMs: number; friendUnlockSeconds: number;
  friendState: string; peerTyping: boolean; peerSeenAt: number;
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
    online: "buddies online", tagline: "Strangers helping strangers — anonymously.",
    asHelper: "As a Helper", asSeeker: "As a Seeker",
    liveBoard: "Live Board", mySkills: "My Skills", mode: "Mode", myFriends: "My Friends",
    findBuddy: "Find my buddy", searching: "Looking for your buddy…", cancel: "Cancel",
    age: "I confirm I am 18+ and agree: be kind, stay anonymous, no personal details.",
    bdOnly: "🇧🇩 Bangladesh only", worldwide: "🌍 Worldwide",
    available: "Available to help", send: "Send", close: "Close",
    waiting: "waiting", helpersOnline: "helpers online",
    illHelp: "I'll help 🙋", dismiss: "Not now",
    thankYouTitle: "Someone is already helping them 💛",
    thankYouBody: "Thank you for your interest, buddy! Your kindness was noticed.",
    meet: "Meet", createMeet: "＋ Create Meet & send invite",
    meetWarn: "Google Meet may show your Google name/photo when joining. Only join if you're comfortable.",
    pasteMeet: "Paste a meet.google.com link", sendLink: "Send link",
    joinMeet: "Join meeting 🎥", copyLink: "Copy link", copied: "Copied!",
    meetInvite: "Your buddy started a Google Meet",
    report: "Report", block: "Block", end: "End", next: "Next buddy",
    placeholder: "Message your buddy…", typing: "Buddy is typing…",
    addFriend: "Add as friend", friendIn: "Friend unlocks in", friendReady: "🔓 Add friend ready",
    friendPrompt: "You've been chatting for 2 minutes — not strangers anymore?",
    waitingAccept: "Waiting for them to accept…", friendAdded: "Friend added 🤝",
    ended: "Chat ended", again: "Find another buddy", home: "Back home",
    opener: "Opener", sampleAd: "Sample ad",
    boardHint: "Tap a skill to send a request to matching buddies online now.",
    skillsHint: "List what you can help with. When someone needs it, you'll get a notification here.",
    customSkill: "Add your own skill…", add: "Add",
    noFriends: "No friends yet. Chat for 2 minutes and add someone you click with.",
    invite: "Invite", remove: "Remove", nickname: "Private nickname",
    wallTitle: "💛 Kindness Wall", wallPlaceholder: "Write a kind note…",
    reply: "Reply", replyPlaceholder: "Supportive reply…", post: "Post",
    requestNote: "One line for your buddy (optional)",
    strictNote: "Strict matching: same mode + same topic + complementary role. No random fallback.",
    launch: "Launch", nextPhase: "Next", later: "Later",
    needsHelp: "needs help with", inMode: "in",
    inviteFrom: "invited you to chat", accept: "Accept",
    searchSkills: "Search skills…", searchGifs: "Search GIFs (mosharraf, নাটক…)",
    banglaGifs: "🇧🇩 বাংলা মজার GIF · Bangla movie/natok clips",
  },
  bn: {
    online: "জন বাডি অনলাইনে", tagline: "অপরিচিতের সাহায্যে অপরিচিত — অজ্ঞাতভাবে।",
    asHelper: "সাহায্যকারী হিসেবে", asSeeker: "সাহায্যপ্রার্থী হিসেবে",
    liveBoard: "লাইভ বোর্ড", mySkills: "আমার দক্ষতা", mode: "মোড", myFriends: "আমার বন্ধু",
    findBuddy: "আমার বাডি খুঁজুন", searching: "আপনার বাডি খুঁজছি…", cancel: "বাতিল",
    age: "আমি নিশ্চিত করছি আমার বয়স ১৮+ এবং মানব: ভদ্র থাকব, অজ্ঞাত থাকব, ব্যক্তিগত তথ্য দেব না।",
    bdOnly: "🇧🇩 শুধু বাংলাদেশ", worldwide: "🌍 সারা বিশ্ব",
    available: "সাহায্যের জন্য উপলব্ধ", send: "পাঠান", close: "বন্ধ করুন",
    waiting: "অপেক্ষায়", helpersOnline: "সাহায্যকারী অনলাইনে",
    illHelp: "আমি সাহায্য করব 🙋", dismiss: "এখন না",
    thankYouTitle: "কেউ ইতিমধ্যে তাকে সাহায্য করছেন 💛",
    thankYouBody: "আগ্রহের জন্য ধন্যবাদ, বাডি! আপনার দয়া লক্ষ্য করা হয়েছে।",
    meet: "Meet", createMeet: "＋ Meet তৈরি করে আমন্ত্রণ পাঠান",
    meetWarn: "Google Meet-এ যোগ দিলে আপনার Google নাম/ছবি দেখাতে পারে। স্বস্তি বোধ করলেই যোগ দিন।",
    pasteMeet: "meet.google.com লিংক পেস্ট করুন", sendLink: "লিংক পাঠান",
    joinMeet: "মিটিংয়ে যোগ দিন 🎥", copyLink: "লিংক কপি", copied: "কপি হয়েছে!",
    meetInvite: "আপনার বাডি Google Meet শুরু করেছেন",
    report: "রিপোর্ট", block: "ব্লক", end: "শেষ", next: "পরের বাডি",
    placeholder: "বাডিকে মেসেজ করুন…", typing: "বাডি লিখছে…",
    addFriend: "বন্ধু হিসেবে যোগ করুন", friendIn: "বন্ধু যোগ খুলবে", friendReady: "🔓 বন্ধু যোগ প্রস্তুত",
    friendPrompt: "২ মিনিট কথা হয়েছে — আর অপরিচিত নন?",
    waitingAccept: "তাদের গ্রহণের অপেক্ষায়…", friendAdded: "বন্ধু যোগ হয়েছে 🤝",
    ended: "চ্যাট শেষ", again: "আরেকজন বাডি খুঁজুন", home: "হোমে ফিরুন",
    opener: "ওপেনার", sampleAd: "নমুনা বিজ্ঞাপন",
    boardHint: "একটি দক্ষতায় ট্যাপ করলে অনলাইনে থাকা মিলে যাওয়া বাডিদের কাছে অনুরোধ যাবে।",
    skillsHint: "আপনি কীতে সাহায্য করতে পারেন লিখুন। কারো দরকার হলে এখানে নোটিফিকেশন পাবেন।",
    customSkill: "নিজের দক্ষতা যোগ করুন…", add: "যোগ",
    noFriends: "এখনো বন্ধু নেই। ২ মিনিট কথা বলে পছন্দের কাউকে যোগ করুন।",
    invite: "ডাকুন", remove: "সরান", nickname: "ব্যক্তিগত ডাকনাম",
    wallTitle: "💛 দয়ার দেয়াল", wallPlaceholder: "দয়ার বার্তা লিখুন…",
    reply: "উত্তর", replyPlaceholder: "সহায়ক উত্তর…", post: "পোস্ট",
    requestNote: "বাডির জন্য এক লাইন (ঐচ্ছিক)",
    strictNote: "কঠোর ম্যাচিং: একই মোড + একই বিষয় + পরিপূরক ভূমিকা। কোনো এলোমেলো ফলব্যাক নেই।",
    launch: "লঞ্চ", nextPhase: "পরবর্তী", later: "পরে",
    needsHelp: "সাহায্য দরকার", inMode: "—",
    inviteFrom: "আপনাকে চ্যাটে ডেকেছেন", accept: "গ্রহণ",
    searchSkills: "দক্ষতা খুঁজুন…", searchGifs: "GIF খুঁজুন (mosharraf, নাটক…)",
    banglaGifs: "🇧🇩 বাংলা মজার GIF · সিনেমা/নাটকের ক্লিপ",
  },
} as const;

function fmtMs(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

export default function UnknownBuddiesApp() {
  const [screen, setScreen] = useState<Screen>("home");
  const [uiLang, setUiLang] = useState<UiLang>("en");
  const [theme, setTheme] = useState("aurora");
  const [reducedMotion, setReducedMotion] = useState(false);
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [ageOk, setAgeOk] = useState(false);
  const [mode, setMode] = useState("help-exchange");
  const [role, setRole] = useState("seeker");
  const [topic, setTopic] = useState("Programming");
  const [customTopic, setCustomTopic] = useState("");
  const [lang, setLang] = useState<LangPref>("both");
  const [bdOnly, setBdOnly] = useState(false);
  const [requestNote, setRequestNote] = useState("");
  const [online, setOnline] = useState<number | null>(null);
  const [board, setBoard] = useState<BoardSkill[]>([]);
  const [modeWaiting, setModeWaiting] = useState<Record<string, number>>({});
  const [skills, setSkills] = useState<string[]>([]);
  const [available, setAvailable] = useState(false);
  const [modal, setModal] = useState<Modal>(null);
  const [boardSearch, setBoardSearch] = useState("");
  const [boardModeFilter, setBoardModeFilter] = useState("all");
  const [customSkill, setCustomSkill] = useState("");
  const [session, setSession] = useState<SessionView | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [tray, setTray] = useState<Tray>(null);
  const [traySearch, setTraySearch] = useState("");
  const [openerOpen, setOpenerOpen] = useState(false);
  const [openerIdx, setOpenerIdx] = useState(0);
  const [status, setStatus] = useState("");
  const [notices, setNotices] = useState<Notice[]>([]);
  const [thankYou, setThankYou] = useState<string | null>(null);
  const [meetOpen, setMeetOpen] = useState(false);
  const [meetLink, setMeetLink] = useState("");
  const [meetError, setMeetError] = useState("");
  const [reportOpen, setReportOpen] = useState(false);
  const [friends, setFriends] = useState<Friend[]>([]);
  const [inviteFrom, setInviteFrom] = useState<{ fromId: string; fromCode: string } | null>(null);
  const [wallPosts, setWallPosts] = useState<WallPost[]>([]);
  const [wallText, setWallText] = useState("");
  const [replyText, setReplyText] = useState<Record<string, string>>({});
  const [portal, setPortal] = useState(false);
  const [nowTick, setNowTick] = useState(Date.now());

  const identityRef = useRef<Identity | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const seenEventsRef = useRef<Set<string>>(new Set());
  const firstSyncRef = useRef(true);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const t = STR[uiLang];
  const modeDef = modeById(mode) || MODES[0];

  // ---------------------------------------------------------- bootstrap
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- hydrating from localStorage/matchMedia (external systems)
    setReducedMotion(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    try {
      const saved = localStorage.getItem("ub_identity");
      if (saved) {
        const idn = JSON.parse(saved) as Identity;
        setIdentity(idn); identityRef.current = idn; setAgeOk(true);
      }
      const savedSkills = localStorage.getItem("ub_skills");
      if (savedSkills) setSkills(JSON.parse(savedSkills) as string[]);
      setAvailable(localStorage.getItem("ub_available") === "1");
    } catch { /* fresh start */ }
    fetch("/api/public").then((r) => r.json()).then((d) => {
      setOnline(d.online); setBoard(d.board || []); setModeWaiting(d.modeWaiting || {});
    }).catch(() => undefined);
  }, []);

  const api = useCallback(async (path: string, init: RequestInit = {}) => {
    const idn = identityRef.current;
    const res = await fetch(path, {
      ...init,
      headers: {
        "Content-Type": "application/json",
        ...(idn ? { Authorization: `Bearer ${idn.token}` } : {}),
        ...(init.headers || {}),
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(data.error || `${path} ${res.status}`), { data, status: res.status });
    return data;
  }, []);

  const ensureIdentity = useCallback(async (): Promise<Identity> => {
    if (identityRef.current) return identityRef.current;
    const res = await fetch("/api/identity", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ageConfirmed: true }),
    });
    if (!res.ok) throw new Error("identity creation failed");
    const data = (await res.json()) as Identity;
    localStorage.setItem("ub_identity", JSON.stringify(data));
    setIdentity(data); identityRef.current = data;
    return data;
  }, []);

  const loadFriends = useCallback(async () => {
    if (!identityRef.current) return;
    try { const d = await api("/api/friends"); setFriends(d.friends || []); } catch { /* offline */ }
  }, [api]);

  // ---------------------------------------------------------- sync loop
  const sync = useCallback(async () => {
    if (!identityRef.current) return;
    try {
      const sid = sessionIdRef.current;
      const d = await api(`/api/sync${sid ? `?sessionId=${encodeURIComponent(sid)}` : ""}`);
      setOnline(d.online); setBoard(d.board || []); setModeWaiting(d.modeWaiting || {});
      for (const ev of d.events || []) {
        if (seenEventsRef.current.has(ev.id)) continue;
        seenEventsRef.current.add(ev.id);
        if (firstSyncRef.current && ev.type === "request_notification") continue;
        if (ev.type === "request_notification") {
          setNotices((prev) => [...prev.filter((n) => n.requestId !== ev.data.requestId), ev.data as Notice]);
        } else if (ev.type === "matched") {
          sessionIdRef.current = ev.data.sessionId;
          setMessages([]); setScreen("chat"); setModal(null); setStatus("");
        } else if (ev.type === "thank_you") {
          setThankYou(String(ev.data.topic || ""));
          setNotices((prev) => prev.filter((n) => normalizeTopic(n.topic) !== normalizeTopic(String(ev.data.topic || ""))));
        } else if (ev.type === "chat_ended") {
          setScreen((prev) => (prev === "chat" ? "ended" : prev));
        } else if (ev.type === "friend_invite") {
          setInviteFrom({ fromId: ev.data.fromId, fromCode: ev.data.fromCode });
        } else if (ev.type === "friend_added") {
          loadFriends();
        }
      }
      firstSyncRef.current = false;
      if (d.session) {
        setSession(d.session);
        if (d.session.ended) setScreen((prev) => (prev === "chat" ? "ended" : prev));
      }
      if (Array.isArray(d.messages) && d.messages.length) {
        setMessages(d.messages);
        api(`/api/sessions/${sid}/seen`, { method: "POST", body: "{}" }).catch(() => undefined);
      }
    } catch { /* transient */ }
  }, [api, loadFriends]);

  useEffect(() => {
    if (!identity) return;
    /* eslint-disable react-hooks/set-state-in-effect -- initial server sync */
    sync();
    loadFriends();
    /* eslint-enable react-hooks/set-state-in-effect */
    const iv = setInterval(sync, 2500);
    return () => clearInterval(iv);
  }, [identity, sync, loadFriends]);

  // Presence heartbeat (skills + availability feed the live board).
  const sendPresence = useCallback(async () => {
    if (!identityRef.current) return;
    try {
      const d = await api("/api/presence", {
        method: "POST", body: JSON.stringify({ skills, available }),
      });
      setOnline(d.online); setBoard(d.board || []); setModeWaiting(d.modeWaiting || {});
    } catch { /* transient */ }
  }, [api, skills, available]);

  useEffect(() => {
    if (!identity) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial presence heartbeat
    sendPresence();
    const iv = setInterval(sendPresence, 20_000);
    return () => clearInterval(iv);
  }, [identity, sendPresence]);

  // Pusher acceleration when configured; polling above stays as fallback.
  useEffect(() => {
    const key = process.env.NEXT_PUBLIC_PUSHER_KEY;
    const cluster = process.env.NEXT_PUBLIC_PUSHER_CLUSTER;
    if (!identity || !key || !cluster) return;
    let pusher: { disconnect: () => void } | null = null;
    import("pusher-js").then(({ default: Pusher }) => {
      const client = new Pusher(key, {
        cluster,
        authEndpoint: "/api/pusher/auth",
        auth: { headers: { Authorization: `Bearer ${identity.token}` } },
      });
      pusher = client;
      const channel = client.subscribe(`private-user-${identity.id}`);
      channel.bind("update", () => { sync(); });
    }).catch(() => undefined);
    return () => { pusher?.disconnect(); };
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
      if (e.key === "Escape") { setTray(null); setModal(null); setMeetOpen(false); setReportOpen(false); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ---------------------------------------------------------- actions
  async function startRequest(overrides?: { mode: string; role: string; topic: string }) {
    if (!ageOk && !identityRef.current) { setStatus(t.age); return; }
    const m = overrides?.mode || mode;
    const r = overrides?.role || role;
    const top = (overrides?.topic || (customTopic.trim() || topic)).trim();
    if (m === "kindness-wall") { openWall(); return; }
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
        setScreen("matching");
        setStatus(d.notified > 0 ? `🔔 ${d.notified} ${t.helpersOnline}` : "");
      }
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Could not start matching.");
    } finally {
      setTimeout(() => setPortal(false), reducedMotion ? 50 : 650);
    }
  }

  async function claimNotice(notice: Notice) {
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
    }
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
    try {
      await api(`/api/sessions/${sid}/${action}`, { method: "POST", body: JSON.stringify(body) });
      sync();
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Action failed.");
    }
  }

  async function endChat(next: boolean) {
    await sessionAction("end");
    sessionIdRef.current = null;
    setSession(null); setMessages([]); setTray(null);
    if (next) startRequest();
    else setScreen("ended");
  }

  async function openWall() {
    setModal(null); setScreen("wall");
    try {
      const d = await fetch("/api/wall").then((r) => r.json());
      setWallPosts(d.posts || []);
    } catch { /* offline */ }
  }

  function saveSkills(next: string[], avail: boolean) {
    setSkills(next); setAvailable(avail);
    localStorage.setItem("ub_skills", JSON.stringify(next));
    localStorage.setItem("ub_available", avail ? "1" : "0");
  }

  const unlockMs = (session?.friendUnlockSeconds || 120) * 1000;
  const activeMs = session ? session.activeMs + (screen === "chat" && !session.ended ? 1000 : 0) : 0;
  void nowTick;
  const unlocked = activeMs >= unlockMs;
  const inChatFlow = screen === "matching" || screen === "chat" || screen === "ended";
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

  const phaseLabel = (phase: string) =>
    phase === "launch" ? `🚀 ${t.launch}` : phase === "next" ? `⏭ ${t.nextPhase}` : `🌙 ${t.later}`;

  // ---------------------------------------------------------- render
  return (
    <div className={`shell theme-${theme} ${reducedMotion ? "reduced-motion" : ""}`} data-screen={screen}>
      {portal && <div className="portal" aria-hidden="true"><div className="portal-ring" /></div>}

      <header className="topbar">
        <button className="brand" onClick={() => setScreen("home")}>Unknown<span>Buddy</span></button>
        <div className="online-pill" aria-live="polite">
          <span className="online-dot" />
          {online === null ? "…" : `${online} ${t.online}`}
        </div>
        <div className="top-actions">
          <button className="ghost-btn" onClick={() => setUiLang(uiLang === "en" ? "bn" : "en")}>
            {uiLang === "en" ? "বাংলা" : "EN"}
          </button>
          <button className="ghost-btn" aria-label="Theme" onClick={() =>
            setTheme(theme === "aurora" ? "sunset" : theme === "sunset" ? "midnight" : "aurora")}>🎨</button>
          <button className="ghost-btn" aria-label="Reduced motion" onClick={() => setReducedMotion(!reducedMotion)}>
            {reducedMotion ? "▶" : "⏸"}
          </button>
        </div>
      </header>

      {/* Helper request notifications, top corner */}
      <div className="notice-stack" aria-live="polite">
        {notices.map((n) => {
          const m = modeById(n.mode);
          const secs = Math.max(0, Math.ceil((n.expiresAt - nowTick) / 1000));
          return (
            <div key={n.requestId} className="notice-card">
              <strong>🔔 {n.fromCode}</strong> {t.needsHelp} <strong>{n.topic}</strong>
              <div className="muted small">{m?.emoji} {m?.[uiLang]} · {secs}s</div>
              {n.message && <p>“{n.message}”</p>}
              <div className="row">
                <button className="primary-btn small" onClick={() => claimNotice(n)}>{t.illHelp}</button>
                <button className="ghost-btn" onClick={() =>
                  setNotices((prev) => prev.filter((x) => x.requestId !== n.requestId))}>{t.dismiss}</button>
              </div>
            </div>
          );
        })}
      </div>

      <div className={`layout ${inChatFlow ? "layout-chat" : "layout-home"}`}>
        {inChatFlow && (
          <aside className="ad-rail ad-left" aria-label={t.sampleAd}>
            <div className="sample-ad ad-food"><span>{t.sampleAd}</span><strong>SnackDash</strong><p>Hot food, fast delivery 🍔</p></div>
          </aside>
        )}

        <main className="stage">
          {screen === "home" && (
            <section className="dashboard">
              <div className="hero">
                <div className="orbs" aria-hidden="true"><span /><span /></div>
                <h1>Unknown<span>Buddy</span></h1>
                <p>{t.tagline}</p>
                <p className="muted small">{t.strictNote}</p>
              </div>

              <div className="panel-grid">
                <div className="panel">
                  <h2>🙋 {t.asHelper}</h2>
                  <button className="dash-btn" onClick={() => setModal("skills")}>
                    <strong>🛠 {t.mySkills}</strong>
                    <span>{skills.length ? skills.slice(0, 3).join(", ") + (skills.length > 3 ? "…" : "") : "—"} · {available ? "🟢" : "⚪"}</span>
                  </button>
                  <div className="dash-stat">
                    {board.reduce((sum, b) => sum + b.waiting, 0)} {t.waiting} · {online ?? "…"} {t.online}
                  </div>
                </div>
                <div className="panel">
                  <h2>🔎 {t.asSeeker}</h2>
                  <button className="dash-btn" onClick={() => setModal("board")}>
                    <strong>📋 {t.liveBoard}</strong>
                    <span>{board.slice(0, 3).map((b) => `${b.skill} (${b.online})`).join(" · ") || "—"}</span>
                  </button>
                  <button className="dash-btn" onClick={() => setModal("mode")}>
                    <strong>{modeDef.emoji} {t.mode}: {modeDef[uiLang]}</strong>
                    <span>{phaseLabel(modeDef.phase)}</span>
                  </button>
                  <button className="dash-btn" onClick={() => { setModal("friends"); loadFriends(); }}>
                    <strong>🤝 {t.myFriends}</strong>
                    <span>{friends.length} · {friends.filter((f) => f.online).length} online</span>
                  </button>
                </div>
              </div>

              <section className="card ready-card">
                <h2>{modeDef.emoji} {modeDef[uiLang]}</h2>
                <p className="muted">{uiLang === "bn" ? modeDef.taglineBn : modeDef.taglineEn}</p>
                {mode !== "kindness-wall" && (
                  <>
                    <div className="segmented">
                      {modeDef.roles.map((r) => (
                        <button key={r.id} className={role === r.id ? "selected" : ""} onClick={() => setRole(r.id)}>
                          {r[uiLang]}
                        </button>
                      ))}
                    </div>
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
                    <div className="segmented">
                      {(["bn", "en", "both"] as LangPref[]).map((l) => (
                        <button key={l} className={lang === l ? "selected" : ""} onClick={() => setLang(l)}>
                          {l === "bn" ? "বাংলা" : l === "en" ? "English" : "Both"}
                        </button>
                      ))}
                    </div>
                    <label className="check-row">
                      <input type="checkbox" checked={bdOnly} onChange={(e) => setBdOnly(e.target.checked)} />
                      <span><strong>{t.bdOnly}</strong> <span className="muted">({t.worldwide} = off)</span></span>
                    </label>
                  </>
                )}
                <label className="check-row">
                  <input type="checkbox" checked={ageOk} onChange={(e) => setAgeOk(e.target.checked)} />
                  <span>{t.age}</span>
                </label>
                {status && <p className="status">{status}</p>}
                <button className="primary-btn" onClick={() => startRequest()}>
                  {mode === "kindness-wall" ? t.wallTitle : `🔎 ${t.findBuddy}`}
                </button>
                {identity && <p className="muted small">Your anonymous code: <code>{identity.code}</code></p>}
                <nav className="legal-links">
                  <a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/safety">Safety</a>
                </nav>
              </section>
            </section>
          )}

          {screen === "matching" && (
            <section className="card center-card">
              <div className="orbs merging" aria-hidden="true"><span /><span /></div>
              <h2>{t.searching}</h2>
              <p>{modeDef.emoji} {modeDef[uiLang]} · {customTopic.trim() || topic} · {bdOnly ? t.bdOnly : t.worldwide}</p>
              <p className="muted small">{t.strictNote}</p>
              {status && <p className="status">{status}</p>}
              <button className="ghost-btn" onClick={async () => {
                try {
                  const d = await api("/api/sync");
                  if (d.myRequest) await api(`/api/requests/${d.myRequest.id}`, { method: "DELETE" });
                } catch { /* noop */ }
                setScreen("home");
              }}>{t.cancel}</button>
            </section>
          )}

          {screen === "chat" && session && (
            <section className="chat-card">
              <div className="chat-header">
                <div>
                  <strong>Buddy</strong> <span className="muted">{session.peerCode}</span>
                  <div className="muted small">
                    {modeById(session.mode)?.emoji} {modeById(session.mode)?.[uiLang]} · {session.topic}
                  </div>
                </div>
                <div className="chat-header-actions">
                  <button className="meet-btn" onClick={() => { setMeetOpen(true); setMeetError(""); }}>
                    🎥 {t.meet}
                  </button>
                  <button className="ghost-btn" onClick={() => setReportOpen(true)}>{t.report}</button>
                  <button className="ghost-btn" onClick={async () => {
                    await api("/api/block", {
                      method: "POST", body: JSON.stringify({ sessionId: session.id }),
                    }).catch(() => undefined);
                    sessionIdRef.current = null; setScreen("ended");
                  }}>{t.block}</button>
                </div>
              </div>

              <div className="slim-strip">
                <span>⏱ {fmtMs(activeMs)}</span>
                <span>
                  {session.friendState === "friends" ? `🤝 ${t.friendAdded}`
                    : unlocked ? t.friendReady
                    : `🔒 ${t.friendIn} ${fmtMs(unlockMs - activeMs)}`}
                </span>
                <div className="progress"><div style={{ width: `${Math.min(100, (activeMs / unlockMs) * 100)}%` }} /></div>
                <button className="opener-btn" onClick={() => setOpenerOpen(!openerOpen)}>✨ {t.opener}</button>
              </div>
              {openerOpen && (
                <div className="opener-panel">
                  <p>{opener}</p>
                  <div className="row">
                    <button className="primary-btn small" onClick={() => { sendMessage("text", opener); setOpenerOpen(false); }}>{t.send}</button>
                    <button className="ghost-btn" onClick={() => setOpenerIdx(openerIdx + 1)}>↻</button>
                    <button className="ghost-btn" onClick={() => setOpenerOpen(false)}>✕</button>
                  </div>
                </div>
              )}
              {status && <p className="status">{status}</p>}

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
                            🎥 {t.meetInvite}
                            <a className="primary-btn small" target="_blank" rel="noreferrer"
                              href={m.text === "new" ? "https://meet.google.com/new" : m.text}>
                              {t.joinMeet}
                            </a>
                            {m.text !== "new" && (
                              <button className="ghost-btn" onClick={() => {
                                navigator.clipboard?.writeText(m.text).catch(() => undefined);
                                setStatus(t.copied);
                              }}>{t.copyLink}</button>
                            )}
                          </span>
                        )}
                        {m.kind === "text" && m.text}
                        {m.reaction && <span className="reaction-badge">{m.reaction}</span>}
                        {mine && session.peerSeenAt >= m.at && <span className="seen">✓✓</span>}
                      </div>
                      {!mine && (
                        <button className="react-btn" aria-label="React"
                          onClick={() => sessionAction("reaction", { messageId: m.id, emoji: "❤️" })}>❤️</button>
                      )}
                    </div>
                  );
                })}
                {session.peerTyping && <p className="typing">{t.typing}</p>}
                <div ref={messagesEndRef} />
              </div>

              {unlocked && session.friendState === "none" && (
                <div className="friend-card">
                  <p>{t.friendPrompt}</p>
                  <div className="row">
                    <button className="primary-btn small"
                      onClick={() => sessionAction("friend", { action: "request" })}>{t.addFriend}</button>
                    <button className="ghost-btn" onClick={() =>
                      setSession({ ...session, friendState: "declined" })}>{t.dismiss}</button>
                  </div>
                </div>
              )}
              {session.friendState === "sent" && <div className="friend-card"><p>{t.waitingAccept}</p></div>}
              {session.friendState === "incoming" && (
                <div className="friend-card">
                  <p>{t.friendPrompt}</p>
                  <div className="row">
                    <button className="primary-btn small"
                      onClick={() => sessionAction("friend", { action: "accept" })}>{t.addFriend}</button>
                    <button className="ghost-btn"
                      onClick={() => sessionAction("friend", { action: "decline" })}>{t.dismiss}</button>
                  </div>
                </div>
              )}

              {tray && (
                <div className="tray">
                  <div className="tray-head">
                    <div className="tray-tabs">
                      {(["emoji", "gif", "sticker"] as const).map((tab) => (
                        <button key={tab} className={tray === tab ? "selected" : ""} onClick={() => setTray(tab)}>
                          {tab === "emoji" ? "😀 Emoji" : tab === "gif" ? "GIF" : "Stickers"}
                        </button>
                      ))}
                    </div>
                    <input value={traySearch} onChange={(e) => setTraySearch(e.target.value)}
                      placeholder={tray === "gif" ? t.searchGifs : "Search"} />
                    <button className="tray-close" aria-label={t.close} onClick={() => setTray(null)}>
                      ✕ {t.close}
                    </button>
                  </div>
                  {tray === "gif" && <div className="tray-group">{t.banglaGifs}</div>}
                  <div className={tray === "gif" ? "gif-grid" : "tray-grid"}>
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
                  </div>
                </div>
              )}

              <div className="chat-actions">
                <button className="ghost-btn" onClick={() => endChat(true)}>{t.next}</button>
                <button className="ghost-btn danger" onClick={() => endChat(false)}>{t.end}</button>
              </div>

              <form className="composer" onSubmit={(e) => { e.preventDefault(); sendMessage("text", input); }}>
                <button type="button" className="icon-btn" aria-label="Emoji / GIF tray"
                  onClick={() => setTray(tray ? null : "emoji")}>
                  {tray ? "✕" : "😀"}
                </button>
                <input value={input} onChange={(e) => onInputChange(e.target.value)}
                  placeholder={t.placeholder} maxLength={1000} />
                <button type="submit" className="primary-btn small">{t.send}</button>
              </form>
            </section>
          )}

          {screen === "ended" && (
            <section className="card center-card">
              <h2>{t.ended}</h2>
              <button className="primary-btn" onClick={() => startRequest()}>{t.again}</button>
              <button className="ghost-btn" onClick={() => setScreen("home")}>{t.home}</button>
            </section>
          )}

          {screen === "wall" && (
            <section className="card wall-card">
              <div className="row space-between">
                <h2>{t.wallTitle}</h2>
                <button className="ghost-btn" onClick={() => setScreen("home")}>✕ {t.close}</button>
              </div>
              <form className="row" onSubmit={async (e) => {
                e.preventDefault();
                if (!ageOk && !identityRef.current) { setStatus(t.age); return; }
                await ensureIdentity();
                try {
                  await api("/api/wall", { method: "POST", body: JSON.stringify({ text: wallText }) });
                  setWallText(""); openWall();
                } catch (err) { setStatus(err instanceof Error ? err.message : "Failed."); }
              }}>
                <input value={wallText} onChange={(e) => setWallText(e.target.value)}
                  placeholder={t.wallPlaceholder} maxLength={500} />
                <button className="primary-btn small" type="submit">{t.post}</button>
              </form>
              {status && <p className="status">{status}</p>}
              {wallPosts.map((p) => (
                <article key={p.id} className="wall-post">
                  <p>{p.text}</p>
                  <div className="muted small">— {p.authorCode} · {new Date(p.at).toLocaleString()}</div>
                  {p.replies.map((r) => (
                    <div key={r.id} className="wall-reply">💬 {r.text} <span className="muted small">— {r.authorCode}</span></div>
                  ))}
                  <form className="row" onSubmit={async (e) => {
                    e.preventDefault();
                    await ensureIdentity();
                    try {
                      await api(`/api/wall/${p.id}/reply`, {
                        method: "POST", body: JSON.stringify({ text: replyText[p.id] || "" }),
                      });
                      setReplyText({ ...replyText, [p.id]: "" }); openWall();
                    } catch (err) { setStatus(err instanceof Error ? err.message : "Failed."); }
                  }}>
                    <input value={replyText[p.id] || ""}
                      onChange={(e) => setReplyText({ ...replyText, [p.id]: e.target.value })}
                      placeholder={t.replyPlaceholder} maxLength={500} />
                    <button className="ghost-btn" type="submit">{t.reply}</button>
                  </form>
                </article>
              ))}
            </section>
          )}
        </main>

        {inChatFlow && (
          <aside className="ad-rail ad-right" aria-label={t.sampleAd}>
            <div className="sample-ad ad-tech"><span>{t.sampleAd}</span><strong>EchoBeat</strong><p>Wireless headphones 🎧</p></div>
          </aside>
        )}
      </div>

      {/* ------------------------------------------------ modals */}
      {modal && (
        <div className="modal-backdrop" onClick={() => setModal(null)}>
          <div className="modal wide" onClick={(e) => e.stopPropagation()}>
            <div className="row space-between">
              <h3>
                {modal === "board" && `📋 ${t.liveBoard}`}
                {modal === "skills" && `🛠 ${t.mySkills}`}
                {modal === "mode" && `${modeDef.emoji} ${t.mode}`}
                {modal === "friends" && `🤝 ${t.myFriends}`}
              </h3>
              <button className="ghost-btn" onClick={() => setModal(null)}>✕ {t.close}</button>
            </div>

            {modal === "board" && (
              <>
                <p className="muted small">{t.boardHint}</p>
                <div className="row">
                  <input value={boardSearch} onChange={(e) => setBoardSearch(e.target.value)}
                    placeholder={t.searchSkills} />
                  <select value={boardModeFilter} onChange={(e) => setBoardModeFilter(e.target.value)}>
                    <option value="all">All modes</option>
                    {MODES.filter((m) => m.id !== "kindness-wall").map((m) => (
                      <option key={m.id} value={m.id}>{m.emoji} {m[uiLang]}</option>
                    ))}
                  </select>
                </div>
                <div className="board-list">
                  {filteredBoard.map((b) => (
                    <button key={b.skill} className="board-row"
                      onClick={() => {
                        const m = MODES.find((mm) =>
                          mm.id !== "kindness-wall" &&
                          mm.topics.some((tp) => normalizeTopic(tp) === normalizeTopic(b.skill))) || modeDef;
                        setMode(m.id); setRole(m.roles[0].id); setTopic(b.skill); setCustomTopic("");
                        startRequest({ mode: m.id, role: m.roles[0].id, topic: b.skill });
                      }}>
                      <strong>{b.skill}</strong>
                      <span>🟢 {b.online} {t.helpersOnline} · ⏳ {b.waiting} {t.waiting}</span>
                    </button>
                  ))}
                  {filteredBoard.length === 0 && <p className="muted">—</p>}
                </div>
              </>
            )}

            {modal === "skills" && (
              <>
                <p className="muted small">{t.skillsHint}</p>
                <label className="check-row">
                  <input type="checkbox" checked={available}
                    onChange={(e) => saveSkills(skills, e.target.checked)} />
                  <span><strong>{t.available}</strong></span>
                </label>
                <div className="chip-grid">
                  {PRESET_SKILLS.map((sk) => (
                    <button key={sk}
                      className={`chip ${skills.some((s) => normalizeTopic(s) === normalizeTopic(sk)) ? "selected" : ""}`}
                      onClick={() => saveSkills(
                        skills.some((s) => normalizeTopic(s) === normalizeTopic(sk))
                          ? skills.filter((s) => normalizeTopic(s) !== normalizeTopic(sk))
                          : [...skills, sk],
                        available,
                      )}>
                      {sk}
                    </button>
                  ))}
                </div>
                <form className="row" onSubmit={(e) => {
                  e.preventDefault();
                  const v = customSkill.trim();
                  if (v) saveSkills([...skills, v], available);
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
                        {sk} ✕
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}

            {modal === "mode" && (
              <div className="mode-list">
                {MODES.map((m) => (
                  <button key={m.id} className={`mode-card ${mode === m.id ? "selected" : ""}`}
                    onClick={() => {
                      setMode(m.id); setRole(m.roles[0].id); setTopic(m.topics[0]); setCustomTopic("");
                      setModal(null);
                      if (m.id === "kindness-wall") openWall();
                    }}>
                    <strong>{m.emoji} {m[uiLang]}</strong>
                    <span className="phase-badge">{phaseLabel(m.phase)}</span>
                    <span className="muted small">{uiLang === "bn" ? m.taglineBn : m.taglineEn}</span>
                    {modeWaiting[m.id] ? <span>⏳ {modeWaiting[m.id]} {t.waiting}</span> : null}
                  </button>
                ))}
              </div>
            )}

            {modal === "friends" && (
              <>
                {friends.length === 0 && <p className="muted">{t.noFriends}</p>}
                {friends.map((f) => (
                  <div key={f.friendId} className="friend-row">
                    <div>
                      <strong>{f.nickname || f.friendCode}</strong>
                      <div className="muted small">
                        {f.online ? "🟢 Online" : "⚪ Offline"} · {f.friendCode} · {modeById(f.metMode)?.[uiLang] || f.metMode} · {f.metTopic}
                      </div>
                    </div>
                    <button className="ghost-btn" onClick={async () => {
                      const d = await api("/api/friends/invite", {
                        method: "POST", body: JSON.stringify({ friendId: f.friendId }),
                      }).catch(() => ({ online: false }));
                      setStatus(d.online ? "🔔 Invite sent" : "Buddy is offline right now.");
                    }}>{t.invite}</button>
                    <button className="ghost-btn" onClick={async () => {
                      const nickname = window.prompt(t.nickname, f.nickname || "");
                      if (nickname === null) return;
                      await api("/api/friends/nickname", {
                        method: "POST", body: JSON.stringify({ friendId: f.friendId, nickname }),
                      });
                      loadFriends();
                    }}>✏️</button>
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
            <div className="big-emoji">💛</div>
            <h3>{t.thankYouTitle}</h3>
            <p>{t.thankYouBody}</p>
            <button className="primary-btn small" onClick={() => setThankYou(null)}>OK</button>
          </div>
        </div>
      )}

      {inviteFrom && (
        <div className="modal-backdrop">
          <div className="modal center">
            <p>🤝 <strong>{inviteFrom.fromCode}</strong> {t.inviteFrom}</p>
            <div className="row center-row">
              <button className="primary-btn small" onClick={async () => {
                const d = await api("/api/friends/invite-accept", {
                  method: "POST", body: JSON.stringify({ fromId: inviteFrom.fromId }),
                });
                sessionIdRef.current = d.sessionId;
                setInviteFrom(null); setMessages([]); setScreen("chat"); sync();
              }}>{t.accept}</button>
              <button className="ghost-btn" onClick={() => setInviteFrom(null)}>{t.dismiss}</button>
            </div>
          </div>
        </div>
      )}

      {meetOpen && (
        <div className="modal-backdrop" onClick={() => setMeetOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <div className="row space-between">
              <h3>🎥 Google Meet</h3>
              <button className="ghost-btn" onClick={() => setMeetOpen(false)}>✕ {t.close}</button>
            </div>
            <p className="muted small">⚠️ {t.meetWarn}</p>
            <button className="primary-btn" onClick={() => {
              window.open("https://meet.google.com/new", "_blank", "noopener");
              setMeetOpen(false);
              sendMessage("meet", "new");
            }}>{t.createMeet}</button>
            <p className="muted small">
              {uiLang === "bn"
                ? "একই রুমে থাকতে, Meet খুলে আসল লিংকটি নিচে পেস্ট করে পাঠান।"
                : "To land in the exact same room, copy the real link from your Meet tab and paste it below."}
            </p>
            <form className="row" onSubmit={(e) => {
              e.preventDefault();
              const link = parseMeetLink(meetLink);
              if (!link) { setMeetError("meet.google.com/abc-defg-hij"); return; }
              setMeetOpen(false); setMeetLink("");
              sendMessage("meet", link);
            }}>
              <input value={meetLink} onChange={(e) => setMeetLink(e.target.value)}
                placeholder={t.pasteMeet} />
              <button className="primary-btn small" type="submit">{t.sendLink}</button>
            </form>
            {meetError && <p className="status">{meetError}</p>}
          </div>
        </div>
      )}

      {reportOpen && session && (
        <div className="modal-backdrop" onClick={() => setReportOpen(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>{t.report}</h3>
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
