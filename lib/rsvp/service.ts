import { randomUUID } from "node:crypto";
import type { Db, Queryable } from "./db";
import { rsvpIsOpen } from "./deadline";
import { composeNotification, type Mailer, type Snapshot } from "./mailer";
import { hit, type Limits } from "./ratelimit";
import { CREATE_KEY_PATTERN, TOKEN_PATTERN, deriveEditToken, newSalt, sha256 } from "./tokens";
import { RsvpError, type RsvpFields, type RsvpView } from "./types";
import { validateRsvp } from "./validate";

export type Deps = {
  db: Db;
  mailer: Mailer;
  now: () => Date;
  notifyTo: string;
  limits?: Limits;
  /** "suppress": record each notice as suppressed and send nothing (previews, tests). Default "send". */
  notifications?: "send" | "suppress";
};

export type Delivery = "sent" | "failed" | "skipped" | "suppressed";
export const SUPPRESSED_NOTE = "Suppressed: notifications are switched off in this environment. No email was sent.";

/** One retry run at a time. The lease expires by itself if a run dies. */
const RETRY_LEASE_MS = 3 * 60 * 1000;
const TOO_MANY = "Too many replies have come from this connection in a short time. Nothing was recorded. Please try again later.";

/** Counts one event for this caller; refuses with "rate_limited" beyond the limit. */
async function limit(deps: Deps, q: Queryable, scope: keyof Limits, client: string | undefined, now: Date) {
  if (!deps.limits || !client) return;
  const result = await hit(q, scope, client, deps.limits[scope], now);
  if (!result.allowed) throw new RsvpError("rate_limited", TOO_MANY, undefined, result.retryAfter);
}

/** Each revision's email is tried at most this many times in all, the first attempt included. */
export const MAX_NOTIFICATION_ATTEMPTS = 5;
/** One retry run handles at most this many notifications. */
export const RETRY_BATCH = 10;
/** A claim older than this was abandoned (the process died mid-send) and may be retried. */
const STALE_CLAIM_MS = 10 * 60 * 1000;

type Row = {
  id: string;
  token_salt: string;
  revision: number;
  respondent_name: string;
  party: RsvpFields["party"];
  household_name: string | null;
  attending: boolean;
  adults: string;
  children: string;
  total: string;
  updated_at: Date;
};

const COLUMNS = "id, token_salt, revision, respondent_name, party, household_name, attending, adults, children, total, updated_at";

const fieldsOf = (row: Row): RsvpFields => ({
  name: row.respondent_name,
  party: row.party,
  householdName: row.household_name,
  attending: row.attending,
  adults: Number(row.adults),
  children: Number(row.children),
  total: Number(row.total),
});

const viewOf = (row: Row): RsvpView => ({ ...fieldsOf(row), revision: row.revision, updatedAt: new Date(row.updated_at).toISOString() });

function requireOpen(now: Date) {
  if (!rsvpIsOpen(now)) throw new RsvpError("closed", "RSVP replies are now closed.");
}

function requireToken(token: unknown): string {
  if (typeof token !== "string" || !token) throw new RsvpError("unauthorised", "An edit link is needed to see or change a reply.");
  // A malformed token gets the same answer as an unknown one.
  if (!TOKEN_PATTERN.test(token)) throw new RsvpError("not_found", "This edit link is not valid.");
  return token;
}

async function queueNotification(q: Queryable, rsvpId: string, revision: number, kind: "new" | "updated", snapshot: Snapshot, now: Date) {
  await q.query(
    `INSERT INTO rsvp_notifications (rsvp_id, revision, kind, snapshot, created_at) VALUES ($1, $2, $3, $4, $5)
     ON CONFLICT (rsvp_id, revision) DO NOTHING`,
    [rsvpId, revision, kind, JSON.stringify(snapshot), now],
  );
}

/**
 * Sends the email owed for one revision, if it is still owed. The claim is a
 * single conditional UPDATE, so two workers cannot both send the same revision.
 * It never throws: a failed email must not undo or hide a saved reply.
 */
export async function deliverNotification(deps: Deps, rsvpId: string, revision: number): Promise<Delivery> {
  try {
    const now = deps.now();
    if (deps.notifications === "suppress") {
      // Kept apart from "sent": nothing left the server, and the retry never picks these up.
      const marked = await deps.db.query(
        `UPDATE rsvp_notifications SET status = 'suppressed', last_error = $3
         WHERE rsvp_id = $1 AND revision = $2 AND status IN ('pending', 'failed') RETURNING revision`,
        [rsvpId, revision, SUPPRESSED_NOTE],
      );
      return marked.rows[0] ? "suppressed" : "skipped";
    }
    const claimed = await deps.db.query<{ kind: "new" | "updated"; snapshot: Snapshot }>(
      `UPDATE rsvp_notifications SET status = 'sending', attempts = attempts + 1, claimed_at = $3
       WHERE rsvp_id = $1 AND revision = $2 AND attempts < $4
         AND (status IN ('pending', 'failed') OR (status = 'sending' AND claimed_at < $5))
       RETURNING kind, snapshot`,
      [rsvpId, revision, now, MAX_NOTIFICATION_ATTEMPTS, new Date(now.getTime() - STALE_CLAIM_MS)],
    );
    const job = claimed.rows[0];
    if (!job) return "skipped";
    try {
      await deps.mailer.send(composeNotification({ rsvpId, revision, kind: job.kind, snapshot: job.snapshot, to: deps.notifyTo }));
    } catch (error) {
      // "Delivery uncertain" marks the one case where the email may have arrived
      // although no confirmation came back. It is retried all the same: a
      // possible second copy is better than a missed reply.
      const uncertain = (error as { uncertain?: unknown } | null)?.uncertain === true;
      const reason = ((uncertain ? "Delivery uncertain (may have been received): " : "") + (error instanceof Error ? error.message : "send failed")).slice(0, 300);
      await deps.db.query(`UPDATE rsvp_notifications SET status = 'failed', last_error = $3 WHERE rsvp_id = $1 AND revision = $2`, [rsvpId, revision, reason]);
      return "failed";
    }
    await deps.db.query(`UPDATE rsvp_notifications SET status = 'sent', sent_at = $3, last_error = NULL WHERE rsvp_id = $1 AND revision = $2`, [rsvpId, revision, deps.now()]);
    return "sent";
  } catch {
    return "failed";
  }
}

export type SaveResult = { response: RsvpView; editToken: string; created: boolean; notification: Delivery };

/**
 * Saves a new reply. createKey is the browser's random value for this form: a
 * repeated or retried request with the same key returns the reply already
 * saved, with the same edit token, and creates nothing.
 */
export async function createRsvp(deps: Deps, input: unknown, client?: string): Promise<SaveResult> {
  const now = deps.now();
  requireOpen(now);
  await deps.db.ready();
  await limit(deps, deps.db, "requests", client, now);
  const createKey = (input as { createKey?: unknown } | null)?.createKey;
  if (typeof createKey !== "string" || !CREATE_KEY_PATTERN.test(createKey)) {
    throw new RsvpError("invalid", "This form could not be identified. Please reload the page and try again.", { createKey: "missing" });
  }
  const fields = validateRsvp(input);

  const id = randomUUID();
  const salt = newSalt();
  const token = deriveEditToken(createKey, salt);
  const keyHash = sha256(createKey);

  const saved = await deps.db.tx(async (q) => {
    const inserted = await q.query<Row>(
      `INSERT INTO rsvps (id, token_hash, create_key_hash, token_salt, revision, respondent_name, party, household_name, attending, adults, children, total, created_at, updated_at)
       VALUES ($1, $2, $3, $4, 1, $5, $6, $7, $8, $9, $10, $11, $12, $12)
       ON CONFLICT (create_key_hash) DO NOTHING
       RETURNING ${COLUMNS}`,
      [id, sha256(token), keyHash, salt, fields.name, fields.party, fields.householdName, fields.attending, fields.adults, fields.children, fields.total, now],
    );
    if (inserted.rows[0]) {
      // Only a reply that is really new counts against the limit; going over it
      // rolls this insert back. A retried request never reaches this line.
      await limit(deps, q, "creates", client, now);
      await queueNotification(q, id, 1, "new", { current: fields, previous: null }, now);
      return { row: inserted.rows[0], created: true };
    }
    const existing = await q.query<Row>(`SELECT ${COLUMNS} FROM rsvps WHERE create_key_hash = $1`, [keyHash]);
    return { row: existing.rows[0], created: false };
  });

  if (!saved.created) {
    // Same form, sent again: hand back what is saved and its original token.
    return { response: viewOf(saved.row), editToken: deriveEditToken(createKey, saved.row.token_salt), created: false, notification: "skipped" };
  }
  const notification = await deliverNotification(deps, id, 1);
  return { response: viewOf(saved.row), editToken: token, created: true, notification };
}

/** Reads one reply. Only its edit token opens it; there is no lookup by name or id. */
export async function readRsvp(deps: Deps, token: unknown, client?: string): Promise<RsvpView> {
  const valid = requireToken(token);
  await deps.db.ready();
  await limit(deps, deps.db, "requests", client, deps.now());
  const found = await deps.db.query<Row>(`SELECT ${COLUMNS} FROM rsvps WHERE token_hash = $1`, [sha256(valid)]);
  if (!found.rows[0]) throw new RsvpError("not_found", "This edit link is not valid.");
  return viewOf(found.rows[0]);
}

/** Changes the existing reply in place. Saving identical answers again changes nothing and sends nothing. */
export async function updateRsvp(deps: Deps, token: unknown, input: unknown, client?: string): Promise<{ response: RsvpView; changed: boolean; notification: Delivery }> {
  const valid = requireToken(token);
  const now = deps.now();
  requireOpen(now);
  await deps.db.ready();
  await limit(deps, deps.db, "requests", client, now);
  const fields = validateRsvp(input);

  const result = await deps.db.tx(async (q) => {
    const found = await q.query<Row>(`SELECT ${COLUMNS} FROM rsvps WHERE token_hash = $1 FOR UPDATE`, [sha256(valid)]);
    const row = found.rows[0];
    if (!row) throw new RsvpError("not_found", "This edit link is not valid.");
    const previous = fieldsOf(row);
    if (JSON.stringify(previous) === JSON.stringify({ ...previous, ...fields })) return { row, changed: false };
    await limit(deps, q, "edits", client, now);
    const updated = await q.query<Row>(
      `UPDATE rsvps SET revision = revision + 1, respondent_name = $2, party = $3, household_name = $4, attending = $5, adults = $6, children = $7, total = $8, updated_at = $9
       WHERE id = $1 RETURNING ${COLUMNS}`,
      [row.id, fields.name, fields.party, fields.householdName, fields.attending, fields.adults, fields.children, fields.total, now],
    );
    await queueNotification(q, row.id, updated.rows[0].revision, "updated", { current: fields, previous }, now);
    return { row: updated.rows[0], changed: true };
  });

  const notification: Delivery = result.changed ? await deliverNotification(deps, result.row.id, result.row.revision) : "skipped";
  return { response: viewOf(result.row), changed: result.changed, notification };
}

/**
 * Retries emails that are still owed: at most RETRY_BATCH per run, and at most
 * MAX_NOTIFICATION_ATTEMPTS per revision ever. It touches no RSVP row, and a
 * revision already marked sent is never sent again.
 */
export async function retryNotifications(deps: Deps): Promise<{ ran: boolean; attempted: number; sent: number; failed: number; suppressed: number; exhausted: number }> {
  await deps.db.ready();
  const now = deps.now();
  // Vercel may start a second run while one is still going, or deliver the same
  // scheduled run twice. A lease in the database lets one run work at a time;
  // the per-notification claim below is the second, independent guard.
  const lease = await deps.db.query(
    `INSERT INTO rsvp_locks (name, locked_until) VALUES ('notification-retry', $2)
     ON CONFLICT (name) DO UPDATE SET locked_until = $2 WHERE rsvp_locks.locked_until <= $1
     RETURNING name`,
    [now, new Date(now.getTime() + RETRY_LEASE_MS)],
  );
  if (!lease.rows[0]) return { ran: false, attempted: 0, sent: 0, failed: 0, suppressed: 0, exhausted: 0 };
  try {
    return { ran: true, ...(await runRetry(deps, now)) };
  } finally {
    await deps.db.query(`UPDATE rsvp_locks SET locked_until = $1 WHERE name = 'notification-retry'`, [now]).catch(() => {});
  }
}

async function runRetry(deps: Deps, now: Date): Promise<{ attempted: number; sent: number; failed: number; suppressed: number; exhausted: number }> {
  // Housekeeping: rate-limit counters older than two days are of no use.
  await deps.db.query(`DELETE FROM rsvp_rate_limits WHERE window_start < $1`, [new Date(now.getTime() - 2 * 24 * 3600 * 1000)]).catch(() => {});
  const due = await deps.db.query<{ rsvp_id: string; revision: number }>(
    `SELECT rsvp_id, revision FROM rsvp_notifications
     WHERE attempts < $1 AND (status IN ('pending', 'failed') OR (status = 'sending' AND claimed_at < $2))
     ORDER BY created_at LIMIT $3`,
    [MAX_NOTIFICATION_ATTEMPTS, new Date(now.getTime() - STALE_CLAIM_MS), RETRY_BATCH],
  );
  let sent = 0;
  let failed = 0;
  let suppressed = 0;
  for (const job of due.rows) {
    const outcome = await deliverNotification(deps, job.rsvp_id, job.revision);
    if (outcome === "sent") sent++;
    else if (outcome === "failed") failed++;
    else if (outcome === "suppressed") suppressed++;
  }
  const exhausted = await deps.db.query<{ n: string }>(`SELECT count(*) AS n FROM rsvp_notifications WHERE status <> 'sent' AND attempts >= $1`, [MAX_NOTIFICATION_ATTEMPTS]);
  return { attempted: due.rows.length, sent, failed, suppressed, exhausted: Number(exhausted.rows[0].n) };
}
