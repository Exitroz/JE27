import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getDeps } from "@/lib/rsvp/runtime";
import { retryNotifications } from "@/lib/rsvp/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const digest = (value: string) => createHash("sha256").update(value).digest();

/**
 * Retries notification emails that are still owed. It returns counts only,
 * never guest details. Vercel Cron calls it with "Authorization: Bearer
 * CRON_SECRET"; the same header works by hand. Without CRON_SECRET it is closed.
 */
async function handle(request: Request) {
  const secret = process.env.CRON_SECRET;
  const given = /^Bearer (.+)$/.exec(request.headers.get("authorization") ?? "")?.[1] ?? "";
  if (!secret || secret.length < 16 || !timingSafeEqual(digest(given), digest(secret))) {
    return NextResponse.json({ error: "unauthorised" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  const deps = getDeps();
  if (!deps) return NextResponse.json({ error: "unavailable" }, { status: 503 });
  try {
    return NextResponse.json(await retryNotifications(deps), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "unavailable" }, { status: 503 });
  }
}

export const GET = handle;
export const POST = handle;
