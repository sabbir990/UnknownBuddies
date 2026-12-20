import { resolveRedisUrl, resolveUpstashRest } from "./env";
import { emptyState, pruneState, type AppState } from "./state";

/**
 * Compare-and-swap document store for the ephemeral realtime state.
 *
 * - Redis, shared across Vercel serverless instances; CAS via a Lua
 *   script so first-to-claim and matching stay atomic. Transport:
 *   Upstash REST (UPSTASH_REDIS_REST_URL + TOKEN, or derived from an
 *   *.upstash.io REDIS_URL), otherwise a TCP/TLS Redis client using
 *   UNKNOWNBUDDY_REDIS_REDIS_URL / REDIS_URL (e.g. Redis Cloud added
 *   through Vercel Marketplace Storage, which has no REST endpoint).
 * - In-memory fallback: local dev and single-instance MVP only. On Vercel
 *   without Upstash, each instance has its own state, so matching only
 *   works between users who land on the same instance. Documented in README.
 */
export interface StateStore {
  kind: "upstash" | "redis" | "memory";
  load(): Promise<AppState>;
  /** Save only if the stored version still equals expectedVersion. */
  save(state: AppState, expectedVersion: number): Promise<boolean>;
}

const STATE_KEY = "unknownbuddy:state:v1";

const CAS_SCRIPT = `
  local cur = redis.call('GET', KEYS[1])
  if cur then
    local ok, decoded = pcall(cjson.decode, cur)
    if ok and decoded.version ~= tonumber(ARGV[1]) then return 0 end
  elseif tonumber(ARGV[1]) ~= 0 then
    return 0
  end
  redis.call('SET', KEYS[1], ARGV[2], 'EX', 86400)
  return 1`;

function parseState(raw: unknown): AppState {
  if (typeof raw !== "string" || !raw) return emptyState();
  try {
    return { ...emptyState(), ...(JSON.parse(raw) as AppState) };
  } catch {
    return emptyState();
  }
}

class MemoryStore implements StateStore {
  kind = "memory" as const;
  private doc: AppState = emptyState();
  async load(): Promise<AppState> {
    return structuredClone(this.doc);
  }
  async save(state: AppState, expectedVersion: number): Promise<boolean> {
    if (this.doc.version !== expectedVersion) return false;
    this.doc = structuredClone(state);
    return true;
  }
}

class UpstashStore implements StateStore {
  kind = "upstash" as const;
  constructor(private url: string, private token: string) {}

  private async command(args: (string | number)[]): Promise<unknown> {
    const res = await fetch(this.url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(args),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Upstash ${res.status}`);
    const data = (await res.json()) as { result?: unknown; error?: string };
    if (data.error) throw new Error(`Upstash: ${data.error}`);
    return data.result;
  }

  async load(): Promise<AppState> {
    return parseState(await this.command(["GET", STATE_KEY]));
  }

  async save(state: AppState, expectedVersion: number): Promise<boolean> {
    const result = await this.command([
      "EVAL", CAS_SCRIPT, 1, STATE_KEY, expectedVersion, JSON.stringify(state),
    ]);
    return result === 1;
  }
}

type RedisClient = import("redis").RedisClientType;

class TcpRedisStore implements StateStore {
  kind = "redis" as const;
  private clientPromise: Promise<RedisClient> | null = null;
  constructor(private url: string) {}

  private client(): Promise<RedisClient> {
    if (!this.clientPromise) {
      this.clientPromise = (async () => {
        const { createClient } = await import("redis");
        const client = createClient({
          url: this.url,
          socket: { connectTimeout: 5000, reconnectStrategy: false },
        }) as RedisClient;
        client.on("error", () => {
          // Surfaced via the failing command; never log the URL/secret.
          this.clientPromise = null;
        });
        await client.connect();
        return client;
      })();
      this.clientPromise.catch(() => { this.clientPromise = null; });
    }
    return this.clientPromise;
  }

  async load(): Promise<AppState> {
    const client = await this.client();
    return parseState(await client.get(STATE_KEY));
  }

  async save(state: AppState, expectedVersion: number): Promise<boolean> {
    const client = await this.client();
    const result = await client.eval(CAS_SCRIPT, {
      keys: [STATE_KEY],
      arguments: [String(expectedVersion), JSON.stringify(state)],
    });
    return result === 1;
  }
}

const globalForStore = globalThis as unknown as { __ubStore?: StateStore };

export function getStore(): StateStore {
  if (!globalForStore.__ubStore) {
    const config = resolveUpstashRest();
    const redisUrl = resolveRedisUrl();
    globalForStore.__ubStore = config
      ? new UpstashStore(config.url, config.token)
      : redisUrl
        ? new TcpRedisStore(redisUrl)
        : new MemoryStore();
  }
  return globalForStore.__ubStore;
}

/**
 * Read-modify-write with CAS retries. The mutator receives a draft state
 * and returns a result; it may run more than once on contention, so it
 * must be pure with respect to the outside world (collect side effects
 * like Pusher notifications in a Set and fire them after commit).
 */
export async function mutate<T>(
  fn: (state: AppState) => T,
): Promise<{ result: T; state: AppState }> {
  const store = getStore();
  for (let attempt = 0; attempt < 8; attempt++) {
    const state = await store.load();
    const expected = state.version;
    pruneState(state);
    const before = JSON.stringify(state);
    const result = fn(state);
    // No-op mutations (seen already recorded, unchanged presence
    // heartbeat, ...) must not rewrite the whole state document: with
    // several chats polling, those writes were pure CAS contention
    // that made real button actions queue behind them.
    if (JSON.stringify(state) === before) return { result, state };
    state.version = expected + 1;
    if (await store.save(state, expected)) return { result, state };
  }
  throw new Error("state contention: please retry");
}

export async function readState(): Promise<AppState> {
  const state = await getStore().load();
  pruneState(state);
  return state;
}
