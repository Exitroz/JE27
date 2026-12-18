import { NextResponse } from "next/server";
import { RSVP_CLOSES_AT, rsvpIsOpen } from "@/lib/rsvp/deadline";
import { clientKey } from "@/lib/rsvp/ratelimit";
import { getDeps, serverNow } from "@/lib/rsvp/runtime";
import { createRsvp, readRsvp, updateRsvp } from "@/lib/rsvp/service";
import { RsvpError } from "@/lib/rsvp/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };
const STATUS = { invalid: 422, closed: 403, not_found: 404, unauthorised: 401, rate_limited: 429 } as const;
const UNAVAILABLE = "Your reply could not be saved just now. Nothing was recorded. Please try again in a little while.";

const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: NO_STORE });

function bearer(request: Request): string | null {
  const header = request.headers.get("authorization");
  if (!header) return null;
  return /^Bearer (.+)$/.exec(header)?.[1] ?? "";
}

function fail(error: unknown) {
  if (error instanceof RsvpError) {
    const response = json({ error: error.code, message: error.message, fields: error.fields }, STATUS[error.code]);
    if (error.retryAfter) response.headers.set("Retry-After", String(error.retryAfter));
    return response;
  }
  // Log the class of failure only: never a request body, a token or a row.
  const code = (error as { code?: unknown } | null)?.code;
  console.error("[rsvp] storage error", typeof code === "string" ? code : "unknown");
  return json({ error: "unavailable", message: UNAVAILABLE }, 503);
}

async function readBody(request: Request): Promise<unknown> {
  if (!(request.headers.get("content-type") ?? "").toLowerCase().startsWith("application/json")) {
    throw new RsvpError("invalid", "Replies must be sent from the RSVP form.");
  }
  const text = await request.text();
  if (text.length > 4096) throw new RsvpError("invalid", "That reply is too long.");
  try {
    return JSON.parse(text);
  } catch {
    throw new RsvpError("invalid", "That reply could not be read.");
  }
}

/** Without an edit token: whether replies are open. With one: that guest's own reply. */
export async function GET(request: Request) {
  const deps = getDeps();
  const state = { open: rsvpIsOpen(serverNow()), closesAt: RSVP_CLOSES_AT.toISOString(), available: deps !== null };
  const token = bearer(request);
  if (token === null) return json(state);
  if (!deps) return json({ error: "unavailable", message: "Replies cannot be read just now. Please try again in a little while." }, 503);
  try {
    return json({ ...state, response: await readRsvp(deps, token, clientKey(request.headers)) });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: Request) {
  try {
    const body = await readBody(request);
    const deps = getDeps();
    if (!deps) return json({ error: "unavailable", message: UNAVAILABLE }, 503);
    const saved = await createRsvp(deps, body, clientKey(request.headers));
    return json({ saved: true, created: saved.created, response: saved.response, editToken: saved.editToken }, saved.created ? 201 : 200);
  } catch (error) {
    return fail(error);
  }
}

export async function PUT(request: Request) {
  try {
    const token = bearer(request);
    const body = await readBody(request);
    const deps = getDeps();
    if (!deps) return json({ error: "unavailable", message: UNAVAILABLE }, 503);
    const saved = await updateRsvp(deps, token, body, clientKey(request.headers));
    return json({ saved: true, changed: saved.changed, response: saved.response });
  } catch (error) {
    return fail(error);
  }
}
