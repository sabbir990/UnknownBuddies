import { resolveUpstashRest } from "./env";
import { emptyState, pruneState, type AppState } from "./state";

/**
 * Compare-and-swap document store for the ephemeral realtime state.
 *
 * - Upstash Redis (UPSTASH_REDIS_REST_URL + UPSTASH_REDIS_REST_TOKEN, or
 *   derived from the Marketplace UNKNOWNBUDDY_REDIS_REDIS_URL / REDIS_URL):
 *   shared across Vercel serverless instances; CAS via a Lua script so
 *   first-to-claim and matching stay atomic.
 * - In-memory fallback: local dev and single-instance MVP only. On Vercel
 *   without Upstash, each instance has its own state, so matching only
 *   works between users who land on the same instance. Documented in README.
 */
export interface StateStore {
  kind: "upstash" | "memory";
  load(): Promise<AppState>;
  /** Save only if the stored version still equals expectedVersion. */
  save(state: AppState, expectedVersion: number): Promise<boolean>;
}

const STATE_KEY = "unknownbuddy:state:v1";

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
    const raw = await this.command(["GET", STATE_KEY]);
    if (typeof raw !== "string" || !raw) return emptyState();
    try {
      return { ...emptyState(), ...(JSON.parse(raw) as AppState) };
    } catch {
      return emptyState();
    }
  }

  async save(state: AppState, expectedVersion: number): Promise<boolean> {
    const script = `
      local cur = redis.call('GET', KEYS[1])
      if cur then
        local ok, decoded = pcall(cjson.decode, cur)
        if ok and decoded.version ~= tonumber(ARGV[1]) then return 0 end
      elseif tonumber(ARGV[1]) ~= 0 then
        return 0
      end
      redis.call('SET', KEYS[1], ARGV[2], 'EX', 86400)
      return 1`;
    const result = await this.command([
      "EVAL", script, 1, STATE_KEY, expectedVersion, JSON.stringify(state),
    ]);
    return result === 1;
  }
}

const globalForStore = globalThis as unknown as { __ubStore?: StateStore };

export function getStore(): StateStore {
  if (!globalForStore.__ubStore) {
    const config = resolveUpstashRest();
    globalForStore.__ubStore = config
      ? new UpstashStore(config.url, config.token)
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
    const result = fn(state);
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
