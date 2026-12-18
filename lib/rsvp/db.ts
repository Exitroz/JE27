import pg from "pg";

export interface Queryable {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  query<T = any>(text: string, params?: unknown[]): Promise<{ rows: T[]; rowCount: number | null }>;
}

export interface Db extends Queryable {
  /** Runs fn in one transaction; rolls back if it throws. */
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
  /** Creates the tables once per process. */
  ready(): Promise<void>;
  close(): Promise<void>;
}

/**
 * Two tables. rsvps holds one row per reply (updated in place, revision counted).
 * rsvp_notifications holds one row per saved revision, so an email is owed, and
 * sent, at most once per revision. Counts are bigint: any safe integer fits.
 */
export const SCHEMA = `
CREATE TABLE IF NOT EXISTS rsvps (
  id uuid PRIMARY KEY,
  token_hash text NOT NULL UNIQUE,
  create_key_hash text NOT NULL UNIQUE,
  token_salt text NOT NULL,
  revision integer NOT NULL DEFAULT 1,
  respondent_name text NOT NULL,
  party text NOT NULL CHECK (party IN ('individual', 'household')),
  household_name text,
  attending boolean NOT NULL,
  adults bigint NOT NULL CHECK (adults >= 0),
  children bigint NOT NULL CHECK (children >= 0),
  total bigint NOT NULL,
  created_at timestamptz NOT NULL,
  updated_at timestamptz NOT NULL,
  CONSTRAINT rsvps_total_is_sum CHECK (total = adults + children),
  CONSTRAINT rsvps_decline_is_zero CHECK (attending OR total = 0),
  CONSTRAINT rsvps_attending_counts_respondent CHECK (NOT attending OR adults >= 1)
);
CREATE TABLE IF NOT EXISTS rsvp_notifications (
  rsvp_id uuid NOT NULL REFERENCES rsvps (id) ON DELETE CASCADE,
  revision integer NOT NULL,
  kind text NOT NULL CHECK (kind IN ('new', 'updated')),
  snapshot jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sending', 'sent', 'failed')),
  attempts integer NOT NULL DEFAULT 0,
  last_error text,
  claimed_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz NOT NULL,
  PRIMARY KEY (rsvp_id, revision)
);
CREATE TABLE IF NOT EXISTS rsvp_rate_limits (
  scope text NOT NULL,
  client text NOT NULL,
  window_start timestamptz NOT NULL,
  hits integer NOT NULL,
  PRIMARY KEY (scope, client, window_start)
);
CREATE TABLE IF NOT EXISTS rsvp_locks (
  name text PRIMARY KEY,
  locked_until timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS rsvp_notifications_unsent ON rsvp_notifications (created_at) WHERE status <> 'sent';
`;

/** Changes to tables that already exist. Each step runs once per database. */
const MIGRATIONS: Array<{ version: number; sql: string }> = [
  {
    // "suppressed": a notice deliberately not sent (preview and test environments).
    version: 2,
    sql: `ALTER TABLE rsvp_notifications DROP CONSTRAINT IF EXISTS rsvp_notifications_status_check;
          ALTER TABLE rsvp_notifications ADD CONSTRAINT rsvp_notifications_status_check
            CHECK (status IN ('pending', 'sending', 'sent', 'failed', 'suppressed'));`,
  },
];

async function migrate(q: Queryable) {
  await q.query("CREATE TABLE IF NOT EXISTS rsvp_schema (version integer PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())");
  const done = new Set((await q.query<{ version: number }>("SELECT version FROM rsvp_schema")).rows.map((r) => r.version));
  for (const step of MIGRATIONS) {
    if (done.has(step.version)) continue;
    await q.query(step.sql);
    await q.query("INSERT INTO rsvp_schema (version) VALUES ($1)", [step.version]);
  }
}

/**
 * Hosted databases hand out "sslmode=require". This driver treats that as full
 * certificate verification today but will weaken it in its next major version,
 * so the strict mode is stated outright. Strings without an sslmode (a local
 * test database) are left alone.
 */
export function strictSsl(connectionString: string): string {
  try {
    const url = new URL(connectionString);
    const mode = url.searchParams.get("sslmode");
    if (mode === "require" || mode === "prefer" || mode === "verify-ca") {
      url.searchParams.set("sslmode", "verify-full");
      return url.toString();
    }
  } catch {
    // Not a URL: let the driver report it.
  }
  return connectionString;
}

export function createPgDb(connectionString: string): Db {
  const pool = new pg.Pool({
    connectionString: strictSsl(connectionString),
    max: Number(process.env.PG_POOL_MAX) || 3,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 10000,
    query_timeout: 8000,
  });
  // An idle connection dropped by the host must not crash the process.
  pool.on("error", () => {});

  let ready: Promise<void> | null = null;

  const db: Db = {
    query: (text, params) => pool.query(text, params as unknown[]) as never,
    async tx(fn) {
      const client = await pool.connect();
      let broken = false;
      try {
        await client.query("BEGIN");
        const result = await fn({ query: (text, params) => client.query(text, params as unknown[]) as never });
        await client.query("COMMIT");
        return result;
      } catch (error) {
        try {
          await client.query("ROLLBACK");
        } catch {
          broken = true;
        }
        throw error;
      } finally {
        client.release(broken);
      }
    },
    ready() {
      ready ??= db
        .tx(async (q) => {
          // Serialise table creation across instances starting at the same moment.
          await q.query("SELECT pg_advisory_xact_lock(20270410)");
          await q.query(SCHEMA);
          await migrate(q);
        })
        .catch((error) => {
          ready = null;
          throw error;
        });
      return ready;
    },
    close: () => pool.end(),
  };
  return db;
}
