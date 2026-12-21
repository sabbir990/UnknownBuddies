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

/** Provisional brand mark until the owner picks a final logo concept. */
export function BrandMark({ size = 22 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" aria-hidden="true" focusable="false" className="brand-mark">
      <defs>
        <linearGradient id="ub-brand-grad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7c5cff" /><stop offset=".55" stopColor="#ff4f9e" />
          <stop offset="1" stopColor="#ffb454" />
        </linearGradient>
      </defs>
      <path d="M24 4a20 20 0 1 1-14.1 34.1L6 42l3.9-3.9A20 20 0 0 1 24 4Z" fill="url(#ub-brand-grad)" />
      <circle cx="17" cy="24" r="2.6" fill="#fff" /><circle cx="24" cy="24" r="2.6" fill="#fff" />
      <circle cx="31" cy="24" r="2.6" fill="#fff" />
    </svg>
  );
}
