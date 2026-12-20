import { describe, expect, it } from "vitest";
import {
  resolveDatabaseUrl,
  resolveRedisUrl,
  resolveUpstashRest,
  upstashRestFromRedisUrl,
} from "../src/lib/env";

describe("database env resolution", () => {
  it("prefers the standard DATABASE_URL", () => {
    expect(resolveDatabaseUrl({
      DATABASE_URL: "postgres://standard",
      UNKNOWNBUDDY_DB_DATABASE_URL: "postgres://prefixed",
    })).toBe("postgres://standard");
  });

  it("falls back to the Marketplace-prefixed Neon name", () => {
    expect(resolveDatabaseUrl({
      UNKNOWNBUDDY_DB_DATABASE_URL: "postgres://prefixed",
    })).toBe("postgres://prefixed");
  });

  it("returns null when neither is set", () => {
    expect(resolveDatabaseUrl({})).toBeNull();
  });
});

describe("upstash env resolution", () => {
  it("prefers the standard REST pair", () => {
    expect(resolveUpstashRest({
      UPSTASH_REDIS_REST_URL: "https://example.upstash.io",
      UPSTASH_REDIS_REST_TOKEN: "fake-token",
      UNKNOWNBUDDY_REDIS_REDIS_URL: "rediss://default:other@other.upstash.io:6379",
    })).toEqual({ url: "https://example.upstash.io", token: "fake-token" });
  });

  it("derives REST endpoint and token from the prefixed REDIS_URL", () => {
    expect(resolveUpstashRest({
      UNKNOWNBUDDY_REDIS_REDIS_URL:
        "rediss://default:fake%2Btoken%3D@us1-example-12345.upstash.io:6379",
    })).toEqual({
      url: "https://us1-example-12345.upstash.io",
      token: "fake+token=",
    });
  });

  it("falls back to plain REDIS_URL", () => {
    expect(resolveUpstashRest({
      REDIS_URL: "redis://default:fake-token@eu1-example.upstash.io:6379",
    })).toEqual({
      url: "https://eu1-example.upstash.io",
      token: "fake-token",
    });
  });

  it("ignores a lone REST URL without its token", () => {
    expect(resolveUpstashRest({
      UPSTASH_REDIS_REST_URL: "https://example.upstash.io",
    })).toBeNull();
  });

  it("does not derive REST for non-Upstash hosts (Redis Cloud)", () => {
    expect(upstashRestFromRedisUrl(
      "rediss://default:fake-token@example-12345.db.redis.io:12345",
    )).toBeNull();
    expect(resolveUpstashRest({
      UNKNOWNBUDDY_REDIS_REDIS_URL:
        "rediss://default:fake-token@example-12345.db.redis.io:12345",
    })).toBeNull();
  });

  it("resolves the raw Redis URL for the TCP client", () => {
    expect(resolveRedisUrl({
      UNKNOWNBUDDY_REDIS_REDIS_URL: "rediss://default:x@h.db.redis.io:12345",
    })).toBe("rediss://default:x@h.db.redis.io:12345");
    expect(resolveRedisUrl({ REDIS_URL: "redis://localhost:6379" }))
      .toBe("redis://localhost:6379");
    expect(resolveRedisUrl({})).toBeNull();
  });

  it("rejects malformed or non-redis URLs", () => {
    expect(upstashRestFromRedisUrl(undefined)).toBeNull();
    expect(upstashRestFromRedisUrl("not a url")).toBeNull();
    expect(upstashRestFromRedisUrl("https://example.com")).toBeNull();
    expect(upstashRestFromRedisUrl("rediss://default@host.upstash.io:6379")).toBeNull();
  });
});
