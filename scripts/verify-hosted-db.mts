// Checks the hosted database named by DATABASE_URL in .env.local, using the
// website's own RSVP code. Run: npm run verify:db
//
// It is meant for a development/test database (for example a Neon "development"
// branch). It writes only records named "ZZ Verification <random>", removes them
// at the end, sends no email, and never prints the connection string.
import { existsSync } from "node:fs";
import { createPgDb } from "../lib/rsvp/db";
import { RSVP_CLOSES_AT } from "../lib/rsvp/deadline";
import type { Mail } from "../lib/rsvp/mailer";
import { DEFAULT_LIMITS } from "../lib/rsvp/ratelimit";
import { createRsvp, readRsvp, retryNotifications, updateRsvp, type Deps } from "../lib/rsvp/service";
import { RsvpError } from "../lib/rsvp/types";

if (!existsSync(".env.local")) {
  console.error("No .env.local file found in the project folder. Create it with a DATABASE_URL line first.");
  process.exit(2);
}
process.loadEnvFile(".env.local");
const url = process.env.DATABASE_URL;
if (!url) {
  console.error(".env.local has no DATABASE_URL line.");
  process.exit(2);
}

let failed = 0;
const check = (name: string, pass: boolean, detail = "") => {
  if (!pass) failed++;
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};
const key = () => crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
const code = async (p: Promise<unknown>) => p.then(() => "ok", (e) => (e instanceof RsvpError ? e.code : "error"));

let host = "";
let pooled = false;
let sslParam = "";
try {
  const parsed = new URL(url);
  host = parsed.hostname;
  pooled = host.includes("-pooler");
  sslParam = parsed.searchParams.get("sslmode") ?? "";
  // Show where it points without showing anything secret.
  console.log(`Database host: ${host.replace(/^[^.]*/, (first) => `${first.slice(0, 3)}…${pooled ? "-pooler" : ""}`)}  database: ${parsed.pathname.slice(1)}`);
} catch {
  console.error("DATABASE_URL is not a valid connection string (it should start with postgresql://).");
  process.exit(2);
}

const tag = `ZZ Verification ${Math.random().toString(36).slice(2, 8)}`;
const client = `verify-${tag.slice(-6)}`;
const outbox: Mail[] = [];
const db = createPgDb(url);
const deps: Deps = { db, mailer: { send: async (m) => void outbox.push(m) }, now: () => new Date(), notifyTo: "nobody@example.invalid", limits: DEFAULT_LIMITS };

try {
  const started = Date.now();
  const info = (await db.query("SELECT version() AS v, (SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()) AS ssl, ('2027-01-10 00:00:00'::timestamp AT TIME ZONE 'America/Edmonton') AS cutoff")).rows[0];
  check("Connects to the hosted database", true, `${String(info.v).split(" ").slice(0, 2).join(" ")}, first answer in ${Date.now() - started} ms`);
  check("Connection is encrypted (TLS)", info.ssl === true || sslParam === "require" || sslParam === "verify-full", info.ssl === true ? "confirmed by the server" : `sslmode=${sslParam || "not set"}, enforced with certificate verification; the pooler does not report it`);
  check("Uses the pooled connection string (recommended on Vercel)", pooled, pooled ? "" : "host has no -pooler; it works, but switch Connection pooling on when copying the string");
  check("Database timezone data agrees: cutoff is 2027-01-10T06:00:00Z", new Date(info.cutoff).toISOString() === "2027-01-10T06:00:00.000Z" && RSVP_CLOSES_AT.toISOString() === "2027-01-10T06:00:00.000Z", new Date(info.cutoff).toISOString());

  await db.ready();
  const tables = (await db.query("SELECT table_name FROM information_schema.tables WHERE table_name LIKE 'rsvp%' ORDER BY 1")).rows.map((r) => r.table_name);
  check("Tables created", ["rsvp_locks", "rsvp_notifications", "rsvp_rate_limits", "rsvps"].every((t) => tables.includes(t)), tables.join(", "));

  const createKey = key();
  const input = { createKey, name: `${tag} A`, party: "household", householdName: "Verification House", attending: true, adults: 2, children: 3 };
  const saved = await createRsvp(deps, input, client);
  check("Create: household saved, server total 5", saved.created && saved.response.total === 5);
  const again = await Promise.all([createRsvp(deps, input, client), createRsvp(deps, input, client)]);
  const n = Number((await db.query("SELECT count(*) AS n FROM rsvps WHERE respondent_name = $1", [`${tag} A`])).rows[0].n);
  check("Repeated create: one record, same edit token", n === 1 && again.every((a) => !a.created && a.editToken === saved.editToken));
  check("Read with the token", (await readRsvp(deps, saved.editToken, client)).name === `${tag} A`);
  check("Read with a wrong token is refused", (await code(readRsvp(deps, "x".repeat(43), client))) === "not_found");
  const edited = await updateRsvp(deps, saved.editToken, { name: `${tag} A`, party: "household", householdName: "Verification House", attending: false }, client);
  check("Edit: same record becomes a decline, total 0, revision 2", edited.changed && edited.response.total === 0 && edited.response.revision === 2);
  const big = await createRsvp(deps, { createKey: key(), name: `${tag} B`, party: "household", attending: true, adults: Number.MAX_SAFE_INTEGER, children: 0 }, client);
  check("Largest safe count stored exactly (bigint column)", (await readRsvp(deps, big.editToken, client)).total === Number.MAX_SAFE_INTEGER);
  check("Notifications queued and handed to the (captured) mailer", outbox.filter((m) => m.subject.includes(tag)).length === 3, `${outbox.length} captured, none sent`);
  const retry = await retryNotifications(deps);
  check("Retry run: takes the lease, nothing owed for these records", retry.ran && outbox.filter((m) => m.subject.includes(tag)).length === 3);

  // Persistence: a brand-new connection pool reads the same data back.
  const second = createPgDb(url);
  const reread = await readRsvp({ ...deps, db: second }, saved.editToken, client);
  await second.close();
  check("Persistence: a new connection reads the saved reply", reread.revision === 2 && reread.attending === false);
  const hits = Number((await db.query("SELECT coalesce(sum(hits), 0) AS n FROM rsvp_rate_limits WHERE client = $1 AND scope = 'creates'", [client])).rows[0].n);
  check("Rate-limit counters live in the database: 2 new replies counted, the 2 repeats not", hits === 2, `${hits}`);
} catch (error) {
  const e = error as { code?: string; message?: string };
  check("Ran to the end", false, `${e.code ?? "error"}: ${(e.message ?? "").replace(/postgres(ql)?:\/\/\S+/gi, "[connection string hidden]").slice(0, 200)}`);
} finally {
  try {
    const removed = await db.query("DELETE FROM rsvps WHERE respondent_name LIKE $1", [`${tag}%`]);
    await db.query("DELETE FROM rsvp_rate_limits WHERE client = $1", [client]);
    const left = Number((await db.query("SELECT count(*) AS n FROM rsvps WHERE respondent_name LIKE 'ZZ Verification%'")).rows[0].n);
    check("Clean-up: verification records removed", left === 0, `${removed.rowCount} removed`);
  } catch {
    check("Clean-up: verification records removed", false, "could not clean up");
  }
  await db.close().catch(() => {});
}

console.log(failed ? `\n${failed} check(s) failed.` : "\nAll hosted-database checks passed.");
process.exit(failed ? 1 : 0);
