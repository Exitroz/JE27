import { readFileSync } from "node:fs";
import { rsvp } from "../../content/site";
import { createPgDb, type Db } from "./db";
import { createSmtpMailer, labelledAsTest, type Mailer } from "./mailer";
import { limitsFromEnv } from "./ratelimit";
import type { Deps } from "./service";

const globals = globalThis as unknown as { __je27?: { db: Db; mailer: Mailer } };

export function databaseUrl(): string | undefined {
  return process.env.DATABASE_URL || process.env.POSTGRES_URL || undefined;
}

/**
 * The server's clock. For the automated tests only, a local run started with
 * RSVP_TEST_MODE=1 may read the time from a file; this is ignored on Vercel.
 */
function now(): Date {
  const file = process.env.RSVP_TEST_CLOCK_FILE;
  if (file && process.env.RSVP_TEST_MODE === "1" && !process.env.VERCEL) {
    try {
      const at = new Date(readFileSync(file, "utf8").trim());
      if (!Number.isNaN(at.getTime())) return at;
    } catch {
      // No file: the real clock.
    }
  }
  return new Date();
}

export const serverNow = now;

/**
 * Whether notification emails really go out. RSVP_NOTIFICATIONS=send or
 * suppress decides it. Left unset, a Vercel preview deployment suppresses
 * (so reviewing a preview can never email the couple by accident) and
 * everything else sends.
 */
export function notificationMode(env: NodeJS.ProcessEnv = process.env): "send" | "suppress" {
  const setting = (env.RSVP_NOTIFICATIONS ?? "").trim().toLowerCase();
  if (setting === "send" || setting === "suppress") return setting;
  return env.VERCEL_ENV === "preview" ? "suppress" : "send";
}

/** Null when no database is configured: the caller answers "unavailable". */
export function getDeps(): Deps | null {
  const url = databaseUrl();
  if (!url) return null;
  if (!globals.__je27) {
    const smtp = createSmtpMailer();
    globals.__je27 = { db: createPgDb(url), mailer: process.env.RSVP_EMAIL_TEST_LABEL === "1" ? labelledAsTest(smtp) : smtp };
  }
  return { ...globals.__je27, now, notifyTo: process.env.RSVP_NOTIFY_TO || rsvp.notifyEmail, limits: limitsFromEnv(), notifications: notificationMode() };
}
