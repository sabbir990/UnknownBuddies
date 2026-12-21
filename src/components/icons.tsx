"use client";

/**
 * UI chrome icons (react-icons / Feather set, tree-shaken).
 * Emoji remain only as user content: picker, reactions, stickers, GIFs.
 * `anim` adds a subtle CSS animation (hover/active/idle); all animations
 * are disabled under prefers-reduced-motion and the in-app motion toggle.
 */
import type { IconType } from "react-icons";
import {
  FiActivity, FiAlertTriangle, FiArrowRight, FiBell, FiBookOpen, FiCheck,
  FiChevronRight, FiClipboard, FiClock, FiCompass, FiCopy, FiFilm, FiEdit, FiFlag, FiGlobe,
  FiHeart, FiHelpCircle, FiLifeBuoy, FiLoader, FiLock, FiMapPin,
  FiMessageCircle, FiMic, FiMoon, FiMoreHorizontal, FiPlay, FiPlus,
  FiRefreshCw, FiRepeat, FiSearch, FiSend, FiShield, FiSkipForward,
  FiSmile, FiTool, FiUnlock, FiUser, FiUserCheck, FiUserPlus, FiUsers,
  FiVideo, FiX, FiZap,
} from "react-icons/fi";

export type IconName =
  | "help" | "study" | "swap" | "interview" | "newcomer" | "local" | "kindness"
  | "bell" | "check" | "chevron" | "clock" | "close" | "copy" | "edit"
  | "flag" | "globe" | "heart" | "loader" | "lock" | "unlock" | "mapPin"
  | "message" | "moon" | "more" | "play" | "plus" | "refresh" | "search"
  | "send" | "shield" | "skip" | "smile" | "tool" | "user" | "userCheck"
  | "userPlus" | "users" | "video" | "zap" | "arrowRight" | "alert"
  | "activity" | "clipboard" | "hand" | "spark" | "film";

const MAP: Record<IconName, IconType> = {
  help: FiLifeBuoy, study: FiBookOpen, swap: FiRepeat, interview: FiMic,
  newcomer: FiCompass, local: FiMapPin, kindness: FiHeart,
  bell: FiBell, check: FiCheck, chevron: FiChevronRight, clock: FiClock,
  close: FiX, copy: FiCopy, edit: FiEdit, flag: FiFlag, globe: FiGlobe,
  heart: FiHeart, loader: FiLoader, lock: FiLock, unlock: FiUnlock,
  mapPin: FiMapPin, message: FiMessageCircle, moon: FiMoon,
  more: FiMoreHorizontal, play: FiPlay, plus: FiPlus, refresh: FiRefreshCw,
  search: FiSearch, send: FiSend, shield: FiShield, skip: FiSkipForward,
  smile: FiSmile, tool: FiTool, user: FiUser, userCheck: FiUserCheck,
  userPlus: FiUserPlus, users: FiUsers, video: FiVideo, zap: FiZap,
  arrowRight: FiArrowRight, alert: FiAlertTriangle, activity: FiActivity,
  clipboard: FiClipboard, hand: FiHelpCircle, spark: FiZap, film: FiFilm,
};

const MODE_ICONS: Record<string, IconName> = {
  "help-exchange": "help", "study-together": "study", "skill-swap": "swap",
  "mock-interview": "interview", "newcomer-buddy": "newcomer",
  "ask-a-local": "local", "kindness-wall": "kindness",
};

export function Icon({ name, size = 18, anim, className = "" }: {
  name: IconName; size?: number;
  anim?: "spin" | "pulse" | "ring" | "float" | "nudge";
  className?: string;
}) {
  const Cmp = MAP[name];
  return (
    <Cmp
      size={size}
      aria-hidden="true"
      focusable="false"
      className={`ui-icon ${anim ? `icon-anim-${anim}` : ""} ${className}`.trim()}
    />
  );
}

export function ModeIcon({ modeId, size = 20 }: { modeId: string; size?: number }) {
  return <Icon name={MODE_ICONS[modeId] ?? "message"} size={size} anim="float" />;
}

/** Umbrella Shelter logo (concept #17, picked by the owner 2026-12-21):
 *  one rose/orange umbrella sheltering a teal and a violet buddy on warm
 *  cream, sky-blue rain. Same artwork as the favicon/app icon. */
export function BrandMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="36 36 440 440" role="img" aria-label="UnknownBuddy logo" focusable="false" className="brand-mark">
      <defs>
        <linearGradient id="ub-cream" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff7ed" /><stop offset="1" stopColor="#ffedd5" />
        </linearGradient>
        <linearGradient id="ub-umbrella" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fb7185" /><stop offset=".5" stopColor="#f97316" />
          <stop offset="1" stopColor="#fb7185" />
        </linearGradient>
      </defs>
      <rect x="36" y="36" width="440" height="440" rx="118" fill="url(#ub-cream)" />
      <g stroke="#38bdf8" strokeWidth="11" strokeLinecap="round">
        <line x1="92" y1="120" x2="78" y2="154" /><line x1="140" y1="84" x2="126" y2="118" />
        <line x1="372" y1="84" x2="358" y2="118" /><line x1="420" y1="120" x2="406" y2="154" />
        <line x1="104" y1="196" x2="90" y2="230" /><line x1="408" y1="196" x2="394" y2="230" />
      </g>
      <path d="M84 262 A172 158 0 0 1 428 262 a43 30 0 0 1 -86 0 a43 30 0 0 1 -86 0 a43 30 0 0 1 -86 0 a43 30 0 0 1 -86 0 Z" fill="url(#ub-umbrella)" />
      <path d="M256 106 L170 262 M256 106 L256 262 M256 106 L342 262" stroke="#fff7ed" strokeWidth="8" strokeOpacity=".65" fill="none" />
      <circle cx="256" cy="98" r="14" fill="#0f766e" />
      <path d="M256 262 V392 a34 34 0 0 1 -68 0" fill="none" stroke="#334155" strokeWidth="17" strokeLinecap="round" />
      <circle cx="176" cy="344" r="36" fill="#14b8a6" />
      <path d="M128 428c8-34 28-50 48-50s40 16 48 50Z" fill="#0f766e" />
      <circle cx="164" cy="338" r="6" fill="#fff" /><circle cx="188" cy="338" r="6" fill="#fff" />
      <path d="M164 354c7 6 17 6 24 0" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
      <circle cx="336" cy="344" r="36" fill="#8b5cf6" />
      <path d="M288 428c8-34 28-50 48-50s40 16 48 50Z" fill="#6d28d9" />
      <circle cx="324" cy="338" r="6" fill="#fff" /><circle cx="348" cy="338" r="6" fill="#fff" />
      <path d="M324 354c7 6 17 6 24 0" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" />
    </svg>
  );
}
