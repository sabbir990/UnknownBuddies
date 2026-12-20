/**
 * Environment resolution for production services.
 *
 * Standard variable names win. Vercel Marketplace integrations created
 * through the dashboard may instead inject prefixed names (for example
 * UNKNOWNBUDDY_DB_DATABASE_URL and UNKNOWNBUDDY_REDIS_REDIS_URL when the
 * resources are named unknownbuddy-db / unknownbuddy-redis), so those are
 * accepted as fallbacks. Values are only ever read server-side and are
 * never logged or returned to clients.
 */

type Env = Record<string, string | undefined>;

export function resolveDatabaseUrl(env: Env = process.env): string | null {
  return env.DATABASE_URL || env.UNKNOWNBUDDY_DB_DATABASE_URL || null;
}

export interface UpstashRestConfig {
  url: string;
  token: string;
}

/**
 * Derive the Upstash REST endpoint + bearer token from a Redis
 * connection URL of the form rediss://default:<token>@<host>:<port>.
 * For Upstash, the REST base is https://<host> and the bearer token is
 * the password portion of the connection URL.
 */
export function upstashRestFromRedisUrl(
  redisUrl: string | undefined,
): UpstashRestConfig | null {
  if (!redisUrl) return null;
  let parsed: URL;
  try {
    parsed = new URL(redisUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== "redis:" && parsed.protocol !== "rediss:") {
    return null;
  }
  if (!parsed.hostname || !parsed.password) return null;
  // REST derivation is Upstash-specific. Other providers (e.g. Redis
  // Cloud via Vercel Marketplace, *.db.redis.io) have no REST endpoint
  // and must be reached with a real Redis client over TCP/TLS.
  if (!parsed.hostname.endsWith(".upstash.io")) return null;
  let token: string;
  try {
    token = decodeURIComponent(parsed.password);
  } catch {
    return null;
  }
  if (!token) return null;
  return { url: `https://${parsed.hostname}`, token };
}

/** Raw Redis connection URL for a TCP/TLS Redis client, if configured. */
export function resolveRedisUrl(env: Env = process.env): string | null {
  return env.UNKNOWNBUDDY_REDIS_REDIS_URL || env.REDIS_URL || null;
}

export function resolveUpstashRest(
  env: Env = process.env,
): UpstashRestConfig | null {
  const url = env.UPSTASH_REDIS_REST_URL;
  const token = env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) return { url, token };
  return (
    upstashRestFromRedisUrl(env.UNKNOWNBUDDY_REDIS_REDIS_URL) ??
    upstashRestFromRedisUrl(env.REDIS_URL)
  );
}
