import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { AgeBand } from "@shared/constants";
import { getDb } from "./db";

export function json(data: unknown, status = 200): Response {
  return Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export function error(message: string, status = 400): Response {
  return json({ error: message }, status);
}

export function newId(prefix = ""): string {
  return prefix + randomBytes(12).toString("base64url");
}

export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

const CODE_WORDS = [
  "river", "tea", "moon", "meadow", "rain", "kite", "boat", "star",
  "mango", "cloud", "lamp", "song", "hill", "wave", "leaf", "dawn",
];
export function newBuddyCode(): string {
  const word = CODE_WORDS[Math.floor(Math.random() * CODE_WORDS.length)];
  const num = Math.floor(100 + Math.random() * 900);
  return `${word}-${num}`;
}

export interface AuthedUser { id: string; code: string; ageBand: AgeBand }

/** Bearer token = "<identityId>.<secret>"; only the hash is stored. */
export async function requireAuth(req: Request): Promise<AuthedUser | null> {
  const header = req.headers.get("authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  const dot = token.indexOf(".");
  if (dot < 1) return null;
  const id = token.slice(0, dot);
  const identity = await getDb().getIdentity(id);
  if (!identity) return null;
  const presented = Buffer.from(hashToken(token));
  const stored = Buffer.from(identity.tokenHash);
  if (presented.length !== stored.length || !timingSafeEqual(presented, stored)) return null;
  return { id: identity.id, code: identity.code, ageBand: identity.ageBand };
}

/**
 * Country from Vercel geo headers. Dev override (x-dev-country header or
 * ?country=) is honoured ONLY when ALLOW_DEV_COUNTRY_OVERRIDE=1, which
 * must never be set in production.
 */
export function detectCountry(req: Request): string | null {
  if (process.env.ALLOW_DEV_COUNTRY_OVERRIDE === "1") {
    const override =
      req.headers.get("x-dev-country") ||
      new URL(req.url).searchParams.get("country");
    if (override) return override.toUpperCase().slice(0, 2);
  }
  const vercel = req.headers.get("x-vercel-ip-country");
  if (vercel) return vercel.toUpperCase().slice(0, 2);
  const cf = req.headers.get("cf-ipcountry");
  if (cf && cf !== "XX") return cf.toUpperCase().slice(0, 2);
  return null;
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const data = (await req.json()) as unknown;
    return data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export function str(v: unknown, max = 500): string {
  return typeof v === "string" ? v.slice(0, max) : "";
}
