import { createHash } from "node:crypto";
import type { Queryable } from "./db";

/** At most `max` events per `windowSec` seconds. max 0 switches a limit off. */
export type Limit = { max: number; windowSec: number };

export type Limits = {
  /** Every call that reaches the database (create, read, edit), per address. A flood guard. */
  requests: Limit;
  /** New replies actually saved, per address. Idempotent retries are not counted. */
  creates: Limit;
  /** Edits that actually change a reply, per address. Identical saves are not counted. */
  edits: Limit;
};

export const DEFAULT_LIMITS: Limits = {
  requests: { max: 60, windowSec: 600 },
  creates: { max: 10, windowSec: 3600 },
  edits: { max: 30, windowSec: 3600 },
};

/** "10/3600" means 10 per hour; "off" disables. Anything unreadable keeps the default. */
function parse(value: string | undefined, fallback: Limit): Limit {
  if (!value) return fallback;
  if (value.trim().toLowerCase() === "off") return { max: 0, windowSec: fallback.windowSec };
  const m = /^(\d{1,9})\/(\d{1,7})$/.exec(value.trim());
  if (!m || Number(m[2]) < 1) return fallback;
  return { max: Number(m[1]), windowSec: Number(m[2]) };
}

export function limitsFromEnv(env: NodeJS.ProcessEnv = process.env): Limits {
  return {
    requests: parse(env.RSVP_RATE_REQUESTS, DEFAULT_LIMITS.requests),
    creates: parse(env.RSVP_RATE_CREATES, DEFAULT_LIMITS.creates),
    edits: parse(env.RSVP_RATE_EDITS, DEFAULT_LIMITS.edits),
  };
}

/**
 * The caller's network address as a one-way hash: the database never holds the
 * address itself. On Vercel the platform sets these headers, so a visitor
 * cannot choose their own value.
 */
export function clientKey(headers: Headers): string {
  const forwarded = headers.get("x-vercel-forwarded-for") || headers.get("x-forwarded-for") || "";
  const address = forwarded.split(",")[0].trim() || headers.get("x-real-ip")?.trim() || "unknown";
  return createHash("sha256").update(`je27-rate:${address}`).digest("hex").slice(0, 32);
}

/**
 * Counts one event in the shared database and says whether it is within the
 * limit. One atomic statement, so every server instance sees the same count.
 */
export async function hit(q: Queryable, scope: keyof Limits, client: string, limit: Limit, now: Date): Promise<{ allowed: boolean; retryAfter: number }> {
  if (limit.max <= 0) return { allowed: true, retryAfter: 0 };
  const windowMs = limit.windowSec * 1000;
  const start = Math.floor(now.getTime() / windowMs) * windowMs;
  const result = await q.query<{ hits: number }>(
    `INSERT INTO rsvp_rate_limits (scope, client, window_start, hits) VALUES ($1, $2, $3, 1)
     ON CONFLICT (scope, client, window_start) DO UPDATE SET hits = rsvp_rate_limits.hits + 1
     RETURNING hits`,
    [scope, client, new Date(start)],
  );
  return { allowed: result.rows[0].hits <= limit.max, retryAfter: Math.max(1, Math.ceil((start + windowMs - now.getTime()) / 1000)) };
}
