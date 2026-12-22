/**
 * Instant no-host video rooms (Jitsi Meet public instance).
 *
 * Why not Google Meet: rooms created server-side under the mother
 * account make both buddies uninvited guests who must knock, and only
 * the (absent) host can admit them on a consumer Gmail account.
 * A Jitsi room needs no host admission: whoever opens the unguessable
 * room URL joins the same room immediately.
 *
 * The room name is the only secret, so it carries 192 bits of crypto
 * randomness (24 bytes -> 32 base64url chars).
 */
export function createVideoRoomUrl(): string {
  const bytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(bytes);
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  const token = btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const room = `UnknownBuddy-${token}`;
  // Skip the prejoin screen and join as an anonymous "Buddy".
  const fragment =
    "config.prejoinConfig.enabled=false" +
    "&config.prejoinPageEnabled=false" +
    `&userInfo.displayName=${encodeURIComponent('"Buddy"')}`;
  return `https://meet.jit.si/${room}#${fragment}`;
}

/** True only for rooms this server minted (used to migrate old
 *  Google Meet links in live sessions to instant rooms). */
export function isVideoRoomUrl(link: string | undefined | null): boolean {
  return Boolean(link && /^https:\/\/meet\.jit\.si\/UnknownBuddy-[A-Za-z0-9_-]{32}(#.*)?$/.test(link));
}
