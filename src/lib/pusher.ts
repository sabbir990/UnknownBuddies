/**
 * Pusher Channels transport (optional but recommended on Vercel).
 * When PUSHER_* env vars are set, the server nudges each affected user's
 * private channel after a state change; the client then syncs immediately.
 * Without Pusher, the client polls /api/sync — same functionality, a
 * couple of seconds slower. Polling remains the source of truth either way.
 */

export function pusherConfigured(): boolean {
  return Boolean(
    process.env.PUSHER_APP_ID &&
    process.env.PUSHER_KEY &&
    process.env.PUSHER_SECRET &&
    process.env.PUSHER_CLUSTER,
  );
}

export function userChannel(userId: string): string {
  return `private-user-${userId}`;
}

type PusherServer = InstanceType<typeof import("pusher")>;
let client: PusherServer | null = null;

async function getClient(): Promise<PusherServer | null> {
  if (!pusherConfigured()) return null;
  if (!client) {
    const Pusher = (await import("pusher")).default;
    client = new Pusher({
      appId: process.env.PUSHER_APP_ID!,
      key: process.env.PUSHER_KEY!,
      secret: process.env.PUSHER_SECRET!,
      cluster: process.env.PUSHER_CLUSTER!,
      useTLS: true,
    });
  }
  return client;
}

/**
 * Fire-and-forget nudge; failures never break or stall the API
 * response. Bounded at 1.5s: with wrong/expired keys the Pusher HTTP
 * call can otherwise hang for tens of seconds, and every caller
 * awaits this before responding. Polling fallback covers delivery.
 */
export async function notifyUsers(userIds: Iterable<string>): Promise<void> {
  const ids = Array.from(new Set(userIds));
  if (!ids.length) return;
  try {
    const pusher = await getClient();
    if (!pusher) return;
    await Promise.race([
      pusher.trigger(ids.map(userChannel), "update", { at: Date.now() }),
      new Promise((resolve) => setTimeout(resolve, 1_500)),
    ]);
  } catch {
    // Polling fallback covers delivery.
  }
}

export async function authorizeChannel(
  socketId: string, channel: string, userId: string,
): Promise<unknown | null> {
  if (channel !== userChannel(userId)) return null;
  const pusher = await getClient();
  if (!pusher) return null;
  return pusher.authorizeChannel(socketId, channel);
}
