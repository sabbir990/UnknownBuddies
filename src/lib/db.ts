import type { AgeBand } from "@shared/constants";
import { resolveDatabaseUrl } from "./env";

/**
 * Durable persistence: identities, friendships, blocks, reports, kindness wall.
 * Postgres via DATABASE_URL (or the Marketplace-prefixed
 * UNKNOWNBUDDY_DB_DATABASE_URL; Neon/Supabase — HTTP driver,
 * serverless-friendly). In-memory fallback for local dev.
 * Deliberately NO chat-history table: messages are ephemeral (see state.ts).
 */

export interface IdentityRow { id: string; code: string; tokenHash: string; createdAt: number; ageBand: AgeBand }
export interface FriendRow {
  friendId: string; friendCode: string; nickname: string | null;
  metMode: string; metTopic: string; createdAt: number;
}
export interface WallPost {
  id: string; authorId: string; authorCode: string; text: string; at: number;
  replies: { id: string; authorCode: string; text: string; at: number }[];
}
export interface FeedbackRow {
  id: string; category: string; message: string;
  replyEmail: string | null; name: string | null;
  buddyId: string | null; buddyCode: string | null;
  context: string | null; emailed: boolean; at: number;
}
export interface ReportRow {
  id: string; reporterId: string; reportedId: string; reason: string;
  mode: string; topic: string; messages: unknown; at: number; status: string;
}

export interface Db {
  kind: "postgres" | "memory";
  createIdentity(row: IdentityRow): Promise<void>;
  getIdentity(id: string): Promise<IdentityRow | null>;
  setAgeBand(id: string, band: AgeBand): Promise<void>;
  addFriendship(a: string, b: string, mode: string, topic: string): Promise<void>;
  areFriends(a: string, b: string): Promise<boolean>;
  listFriends(id: string): Promise<FriendRow[]>;
  /** Friends + blocked ids in ONE query: /api/sync polls this, so each
   *  saved Neon round trip matters on the free tier. No caching, so
   *  blocks/friend changes are never stale. */
  listFriendsAndBlocked(id: string): Promise<{ friends: FriendRow[]; blocked: Set<string> }>;
  setNickname(ownerId: string, friendId: string, nickname: string): Promise<void>;
  removeFriendship(a: string, b: string): Promise<void>;
  addBlock(blockerId: string, blockedId: string): Promise<void>;
  blockedPairIds(id: string): Promise<Set<string>>;
  addReport(row: ReportRow): Promise<void>;
  addFeedback(row: FeedbackRow): Promise<void>;
  listFeedback(limit: number): Promise<FeedbackRow[]>;
  setFeedbackEmailed(id: string, emailed: boolean): Promise<void>;
  listReports(limit: number): Promise<ReportRow[]>;
  addWallPost(post: Omit<WallPost, "replies">): Promise<void>;
  listWallPosts(limit: number): Promise<WallPost[]>;
  addWallReply(postId: string, reply: WallPost["replies"][number] & { authorId: string }): Promise<boolean>;
  /** Server-only key/value settings (e.g. Google Meet refresh token).
   *  Never exposed through any API response. */
  getSetting(key: string): Promise<string | null>;
  /** Atomic: stores only if absent. Returns false if already present. */
  setSettingIfAbsent(key: string, value: string): Promise<boolean>;
  deleteSetting(key: string): Promise<void>;
}

// ------------------------------------------------------------ in-memory
class MemoryDb implements Db {
  kind = "memory" as const;
  identities = new Map<string, IdentityRow>();
  friendships = new Map<string, { a: string; b: string; mode: string; topic: string; at: number; nickA: string | null; nickB: string | null }>();
  blocks = new Set<string>();
  reports: ReportRow[] = [];
  feedback: FeedbackRow[] = [];
  wall: WallPost[] = [];
  settings = new Map<string, string>();

  private pairKey(a: string, b: string) { return [a, b].sort().join("|"); }

  async createIdentity(row: IdentityRow) { this.identities.set(row.id, row); }
  async getIdentity(id: string) { return this.identities.get(id) ?? null; }
  async setAgeBand(id: string, band: AgeBand) {
    const row = this.identities.get(id);
    if (row) row.ageBand = band;
  }
  async addFriendship(a: string, b: string, mode: string, topic: string) {
    const key = this.pairKey(a, b);
    if (!this.friendships.has(key)) {
      this.friendships.set(key, { a, b, mode, topic, at: Date.now(), nickA: null, nickB: null });
    }
  }
  async areFriends(a: string, b: string) { return this.friendships.has(this.pairKey(a, b)); }
  async listFriends(id: string): Promise<FriendRow[]> {
    const out: FriendRow[] = [];
    for (const f of this.friendships.values()) {
      if (f.a !== id && f.b !== id) continue;
      const friendId = f.a === id ? f.b : f.a;
      out.push({
        friendId,
        friendCode: this.identities.get(friendId)?.code ?? "buddy",
        nickname: f.a === id ? f.nickA : f.nickB,
        metMode: f.mode, metTopic: f.topic, createdAt: f.at,
      });
    }
    return out.sort((x, y) => y.createdAt - x.createdAt);
  }
  async listFriendsAndBlocked(id: string) {
    const [friends, blocked] = await Promise.all([
      this.listFriends(id), this.blockedPairIds(id),
    ]);
    return { friends, blocked };
  }
  async setNickname(ownerId: string, friendId: string, nickname: string) {
    const f = this.friendships.get(this.pairKey(ownerId, friendId));
    if (!f) return;
    if (f.a === ownerId) f.nickA = nickname; else f.nickB = nickname;
  }
  async removeFriendship(a: string, b: string) { this.friendships.delete(this.pairKey(a, b)); }
  async addBlock(blockerId: string, blockedId: string) { this.blocks.add(`${blockerId}|${blockedId}`); }
  async blockedPairIds(id: string) {
    const out = new Set<string>();
    for (const key of this.blocks) {
      const [a, b] = key.split("|");
      if (a === id) out.add(b);
      if (b === id) out.add(a);
    }
    return out;
  }
  async addReport(row: ReportRow) { this.reports.push(row); }
  async listReports(limit: number) { return [...this.reports].reverse().slice(0, limit); }
  async addFeedback(row: FeedbackRow) { this.feedback.push(row); }
  async listFeedback(limit: number) { return [...this.feedback].reverse().slice(0, limit); }
  async setFeedbackEmailed(id: string, emailed: boolean) {
    const row = this.feedback.find((f) => f.id === id);
    if (row) row.emailed = emailed;
  }
  async addWallPost(post: Omit<WallPost, "replies">) { this.wall.unshift({ ...post, replies: [] }); }
  async listWallPosts(limit: number) { return this.wall.slice(0, limit); }
  async addWallReply(postId: string, reply: WallPost["replies"][number] & { authorId: string }) {
    const post = this.wall.find((p) => p.id === postId);
    if (!post) return false;
    post.replies.push(reply);
    return true;
  }
  async getSetting(key: string) { return this.settings.get(key) ?? null; }
  async setSettingIfAbsent(key: string, value: string) {
    if (this.settings.has(key)) return false;
    this.settings.set(key, value);
    return true;
  }
  async deleteSetting(key: string) { this.settings.delete(key); }
}

// ------------------------------------------------------------ postgres
type Sql = import("@neondatabase/serverless").NeonQueryFunction<false, false>;

class PostgresDb implements Db {
  kind = "postgres" as const;
  private sqlPromise: Promise<Sql> | null = null;
  constructor(private url: string) {}

  private async sql(): Promise<Sql> {
    if (!this.sqlPromise) {
      this.sqlPromise = (async () => {
        const { neon } = await import("@neondatabase/serverless");
        const sql = neon(this.url);
        await sql`
          CREATE TABLE IF NOT EXISTS identities (
            id TEXT PRIMARY KEY, code TEXT NOT NULL,
            token_hash TEXT NOT NULL, created_at BIGINT NOT NULL)`;
        // Identities created before the age rule confirmed 18+ at signup,
        // so the column defaults to '18+' for existing rows.
        await sql`ALTER TABLE identities ADD COLUMN IF NOT EXISTS age_band TEXT NOT NULL DEFAULT '18+'`;
        await sql`
          CREATE TABLE IF NOT EXISTS friendships (
            user_a TEXT NOT NULL, user_b TEXT NOT NULL,
            met_mode TEXT NOT NULL, met_topic TEXT NOT NULL,
            nick_a TEXT, nick_b TEXT, created_at BIGINT NOT NULL,
            PRIMARY KEY (user_a, user_b))`;
        await sql`
          CREATE TABLE IF NOT EXISTS blocks (
            blocker_id TEXT NOT NULL, blocked_id TEXT NOT NULL,
            created_at BIGINT NOT NULL, PRIMARY KEY (blocker_id, blocked_id))`;
        await sql`
          CREATE TABLE IF NOT EXISTS reports (
            id TEXT PRIMARY KEY, reporter_id TEXT NOT NULL, reported_id TEXT NOT NULL,
            reason TEXT NOT NULL, mode TEXT NOT NULL, topic TEXT NOT NULL,
            messages JSONB NOT NULL, created_at BIGINT NOT NULL,
            status TEXT NOT NULL DEFAULT 'open')`;
        await sql`
          CREATE TABLE IF NOT EXISTS feedback (
            id TEXT PRIMARY KEY, category TEXT NOT NULL, message TEXT NOT NULL,
            reply_email TEXT, name TEXT, buddy_id TEXT, buddy_code TEXT,
            context TEXT, emailed BOOLEAN NOT NULL DEFAULT FALSE,
            created_at BIGINT NOT NULL)`;
        await sql`
          CREATE TABLE IF NOT EXISTS wall_posts (
            id TEXT PRIMARY KEY, author_id TEXT NOT NULL, author_code TEXT NOT NULL,
            text TEXT NOT NULL, created_at BIGINT NOT NULL)`;
        await sql`
          CREATE TABLE IF NOT EXISTS app_settings (
            key TEXT PRIMARY KEY, value TEXT NOT NULL,
            created_at BIGINT NOT NULL)`;
        await sql`
          CREATE TABLE IF NOT EXISTS wall_replies (
            id TEXT PRIMARY KEY, post_id TEXT NOT NULL REFERENCES wall_posts(id) ON DELETE CASCADE,
            author_id TEXT NOT NULL, author_code TEXT NOT NULL,
            text TEXT NOT NULL, created_at BIGINT NOT NULL)`;
        return sql;
      })();
    }
    return this.sqlPromise;
  }

  private pair(a: string, b: string): [string, string] {
    return a < b ? [a, b] : [b, a];
  }

  async createIdentity(row: IdentityRow) {
    const sql = await this.sql();
    await sql`INSERT INTO identities (id, code, token_hash, created_at, age_band)
      VALUES (${row.id}, ${row.code}, ${row.tokenHash}, ${row.createdAt}, ${row.ageBand})
      ON CONFLICT (id) DO NOTHING`;
  }
  async getIdentity(id: string) {
    const sql = await this.sql();
    const rows = await sql`SELECT id, code, token_hash, created_at, age_band FROM identities WHERE id = ${id}`;
    const r = rows[0] as Record<string, unknown> | undefined;
    if (!r) return null;
    const row: IdentityRow = {
      id: String(r.id), code: String(r.code), tokenHash: String(r.token_hash),
      createdAt: Number(r.created_at),
      ageBand: r.age_band === "14-17" ? "14-17" : "18+",
    };
    return row;
  }
  async setAgeBand(id: string, band: AgeBand) {
    const sql = await this.sql();
    await sql`UPDATE identities SET age_band = ${band} WHERE id = ${id}`;
  }
  async addFriendship(a: string, b: string, mode: string, topic: string) {
    const sql = await this.sql();
    const [x, y] = this.pair(a, b);
    await sql`INSERT INTO friendships (user_a, user_b, met_mode, met_topic, created_at)
      VALUES (${x}, ${y}, ${mode}, ${topic}, ${Date.now()}) ON CONFLICT DO NOTHING`;
  }
  async areFriends(a: string, b: string) {
    const sql = await this.sql();
    const [x, y] = this.pair(a, b);
    const rows = await sql`SELECT 1 FROM friendships WHERE user_a = ${x} AND user_b = ${y}`;
    return rows.length > 0;
  }
  async listFriends(id: string): Promise<FriendRow[]> {
    const sql = await this.sql();
    const rows = await sql`
      SELECT f.*, i.code AS friend_code,
        CASE WHEN f.user_a = ${id} THEN f.user_b ELSE f.user_a END AS friend_id,
        CASE WHEN f.user_a = ${id} THEN f.nick_a ELSE f.nick_b END AS nickname
      FROM friendships f
      JOIN identities i ON i.id = CASE WHEN f.user_a = ${id} THEN f.user_b ELSE f.user_a END
      WHERE f.user_a = ${id} OR f.user_b = ${id}
      ORDER BY f.created_at DESC`;
    return (rows as Record<string, unknown>[]).map((r) => ({
      friendId: String(r.friend_id), friendCode: String(r.friend_code),
      nickname: r.nickname ? String(r.nickname) : null,
      metMode: String(r.met_mode), metTopic: String(r.met_topic),
      createdAt: Number(r.created_at),
    }));
  }
  async listFriendsAndBlocked(id: string) {
    const sql = await this.sql();
    // Plain UNION ALL rows (kind-tagged): one Neon round trip, no
    // json_agg cleverness to break on the serverless driver.
    const rows = await sql`
      SELECT 'friend' AS kind,
             CASE WHEN fr.user_a = ${id} THEN fr.user_b ELSE fr.user_a END AS friend_id,
             i.code AS friend_code,
             CASE WHEN fr.user_a = ${id} THEN fr.nick_a ELSE fr.nick_b END AS nickname,
             fr.met_mode AS met_mode, fr.met_topic AS met_topic,
             fr.created_at AS created_at, NULL::text AS other
      FROM friendships fr
      JOIN identities i
        ON i.id = CASE WHEN fr.user_a = ${id} THEN fr.user_b ELSE fr.user_a END
      WHERE fr.user_a = ${id} OR fr.user_b = ${id}
      UNION ALL
      SELECT 'blocked', NULL, NULL, NULL, NULL, NULL, NULL, blocked_id
      FROM blocks WHERE blocker_id = ${id}
      UNION ALL
      SELECT 'blocked', NULL, NULL, NULL, NULL, NULL, NULL, blocker_id
      FROM blocks WHERE blocked_id = ${id}`;
    const friends: FriendRow[] = [];
    const blocked = new Set<string>();
    for (const r of rows as Record<string, unknown>[]) {
      if (r.kind === "friend") {
        friends.push({
          friendId: String(r.friend_id), friendCode: String(r.friend_code),
          nickname: r.nickname ? String(r.nickname) : null,
          metMode: String(r.met_mode), metTopic: String(r.met_topic),
          createdAt: Number(r.created_at),
        });
      } else if (r.other) blocked.add(String(r.other));
    }
    friends.sort((x, y) => y.createdAt - x.createdAt);
    return { friends, blocked };
  }
  async setNickname(ownerId: string, friendId: string, nickname: string) {
    const sql = await this.sql();
    const [x, y] = this.pair(ownerId, friendId);
    if (ownerId === x) {
      await sql`UPDATE friendships SET nick_a = ${nickname} WHERE user_a = ${x} AND user_b = ${y}`;
    } else {
      await sql`UPDATE friendships SET nick_b = ${nickname} WHERE user_a = ${x} AND user_b = ${y}`;
    }
  }
  async removeFriendship(a: string, b: string) {
    const sql = await this.sql();
    const [x, y] = this.pair(a, b);
    await sql`DELETE FROM friendships WHERE user_a = ${x} AND user_b = ${y}`;
  }
  async addBlock(blockerId: string, blockedId: string) {
    const sql = await this.sql();
    await sql`INSERT INTO blocks (blocker_id, blocked_id, created_at)
      VALUES (${blockerId}, ${blockedId}, ${Date.now()}) ON CONFLICT DO NOTHING`;
  }
  async blockedPairIds(id: string) {
    const sql = await this.sql();
    const rows = await sql`
      SELECT blocked_id AS other FROM blocks WHERE blocker_id = ${id}
      UNION SELECT blocker_id AS other FROM blocks WHERE blocked_id = ${id}`;
    return new Set((rows as Record<string, unknown>[]).map((r) => String(r.other)));
  }
  async addReport(row: ReportRow) {
    const sql = await this.sql();
    await sql`INSERT INTO reports (id, reporter_id, reported_id, reason, mode, topic, messages, created_at, status)
      VALUES (${row.id}, ${row.reporterId}, ${row.reportedId}, ${row.reason}, ${row.mode},
              ${row.topic}, ${JSON.stringify(row.messages)}, ${row.at}, ${row.status})`;
  }
  async listReports(limit: number): Promise<ReportRow[]> {
    const sql = await this.sql();
    const rows = await sql`SELECT * FROM reports ORDER BY created_at DESC LIMIT ${limit}`;
    return (rows as Record<string, unknown>[]).map((r) => ({
      id: String(r.id), reporterId: String(r.reporter_id), reportedId: String(r.reported_id),
      reason: String(r.reason), mode: String(r.mode), topic: String(r.topic),
      messages: r.messages, at: Number(r.created_at), status: String(r.status),
    }));
  }
  async addFeedback(row: FeedbackRow) {
    const sql = await this.sql();
    await sql`INSERT INTO feedback (id, category, message, reply_email, name, buddy_id, buddy_code, context, emailed, created_at)
      VALUES (${row.id}, ${row.category}, ${row.message}, ${row.replyEmail}, ${row.name},
              ${row.buddyId}, ${row.buddyCode}, ${row.context}, ${row.emailed}, ${row.at})`;
  }
  async listFeedback(limit: number): Promise<FeedbackRow[]> {
    const sql = await this.sql();
    const rows = await sql`SELECT * FROM feedback ORDER BY created_at DESC LIMIT ${limit}`;
    return (rows as Record<string, unknown>[]).map((r) => ({
      id: String(r.id), category: String(r.category), message: String(r.message),
      replyEmail: r.reply_email ? String(r.reply_email) : null,
      name: r.name ? String(r.name) : null,
      buddyId: r.buddy_id ? String(r.buddy_id) : null,
      buddyCode: r.buddy_code ? String(r.buddy_code) : null,
      context: r.context ? String(r.context) : null,
      emailed: Boolean(r.emailed), at: Number(r.created_at),
    }));
  }
  async setFeedbackEmailed(id: string, emailed: boolean) {
    const sql = await this.sql();
    await sql`UPDATE feedback SET emailed = ${emailed} WHERE id = ${id}`;
  }
  async addWallPost(post: Omit<WallPost, "replies">) {
    const sql = await this.sql();
    await sql`INSERT INTO wall_posts (id, author_id, author_code, text, created_at)
      VALUES (${post.id}, ${post.authorId}, ${post.authorCode}, ${post.text}, ${post.at})`;
  }
  async listWallPosts(limit: number): Promise<WallPost[]> {
    const sql = await this.sql();
    const posts = await sql`SELECT * FROM wall_posts ORDER BY created_at DESC LIMIT ${limit}`;
    const out: WallPost[] = [];
    for (const p of posts as Record<string, unknown>[]) {
      const replies = await sql`SELECT * FROM wall_replies WHERE post_id = ${String(p.id)} ORDER BY created_at ASC`;
      out.push({
        id: String(p.id), authorId: String(p.author_id), authorCode: String(p.author_code),
        text: String(p.text), at: Number(p.created_at),
        replies: (replies as Record<string, unknown>[]).map((r) => ({
          id: String(r.id), authorCode: String(r.author_code),
          text: String(r.text), at: Number(r.created_at),
        })),
      });
    }
    return out;
  }
  async addWallReply(postId: string, reply: WallPost["replies"][number] & { authorId: string }) {
    const sql = await this.sql();
    const rows = await sql`SELECT 1 FROM wall_posts WHERE id = ${postId}`;
    if (!rows.length) return false;
    await sql`INSERT INTO wall_replies (id, post_id, author_id, author_code, text, created_at)
      VALUES (${reply.id}, ${postId}, ${reply.authorId}, ${reply.authorCode}, ${reply.text}, ${reply.at})`;
    return true;
  }
  async getSetting(key: string) {
    const sql = await this.sql();
    const rows = await sql`SELECT value FROM app_settings WHERE key = ${key}`;
    const r = rows[0] as Record<string, unknown> | undefined;
    return r ? String(r.value) : null;
  }
  async setSettingIfAbsent(key: string, value: string) {
    const sql = await this.sql();
    const rows = await sql`
      INSERT INTO app_settings (key, value, created_at)
      VALUES (${key}, ${value}, ${Date.now()})
      ON CONFLICT (key) DO NOTHING RETURNING key`;
    return rows.length > 0;
  }
  async deleteSetting(key: string) {
    const sql = await this.sql();
    await sql`DELETE FROM app_settings WHERE key = ${key}`;
  }
}

const globalForDb = globalThis as unknown as { __ubDb?: Db };

export function getDb(): Db {
  if (!globalForDb.__ubDb) {
    const url = resolveDatabaseUrl();
    globalForDb.__ubDb = url ? new PostgresDb(url) : new MemoryDb();
  }
  return globalForDb.__ubDb;
}
