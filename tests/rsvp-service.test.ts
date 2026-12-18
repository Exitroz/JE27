// RSVP rules against a real PostgreSQL (disposable, in Docker), through the same
// database code the website uses. The clock and the mailer are injected.
// Run: npm run test:rsvp
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { createPgDb, type Db } from "../lib/rsvp/db";
import { RSVP_CLOSES_AT, resolveClosesAt, rsvpIsOpen, zonedTimeToInstant } from "../lib/rsvp/deadline";
import type { Mail, Mailer } from "../lib/rsvp/mailer";
import { MAX_NOTIFICATION_ATTEMPTS, createRsvp, deliverNotification, readRsvp, retryNotifications, updateRsvp, type Deps } from "../lib/rsvp/service";
import { RsvpError } from "../lib/rsvp/types";
// @ts-expect-error plain JavaScript test helper
import { createTestDatabase, ensurePostgres } from "./helpers.mjs";

const BEFORE = new Date("2026-12-18T12:00:00Z");
const key = () => crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");

let database: { url: string; drop(): Promise<void> };
let db: Db;
let outbox: Mail[];
let mailOk: boolean;
let clock: Date;
let deps: Deps;

const mailer: Mailer = {
  async send(mail) {
    if (!mailOk) throw new Error("simulated mail outage");
    outbox.push(mail);
  },
};

const rows = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows;
const count = async (table: string) => Number((await rows(`SELECT count(*) AS n FROM ${table}`))[0].n);
const rejects = (promise: Promise<unknown>, code: string) =>
  assert.rejects(promise, (error: unknown) => error instanceof RsvpError && error.code === code);

before(async () => {
  await ensurePostgres();
  database = await createTestDatabase();
  db = createPgDb(database.url);
  deps = { db, mailer, now: () => clock, notifyTo: "couple@example.test" };
});

after(async () => {
  await db.close();
  await database.drop();
});

function reset() {
  outbox = [];
  mailOk = true;
  clock = BEFORE;
}

describe("deadline", () => {
  test("closes at local midnight, 10 January 2027, America/Edmonton", () => {
    // Calgary is on UTC-6 all year from 2026 (tzdata 2026e): midnight is 06:00 UTC.
    assert.equal(RSVP_CLOSES_AT.toISOString(), "2027-01-10T06:00:00.000Z");
    assert.equal(zonedTimeToInstant("2027-01-10T00:00:00", "America/Edmonton").toISOString(), "2027-01-10T06:00:00.000Z");
    assert.equal(rsvpIsOpen(new Date("2027-01-10T05:59:59.999Z")), true);
    assert.equal(rsvpIsOpen(new Date("2027-01-10T06:00:00.000Z")), false);
  });
  test("a host with older timezone data cannot stay open an hour late", () => {
    const stale = new Date("2027-01-10T07:00:00.000Z"); // what pre-2026 rules would calculate
    assert.equal(resolveClosesAt("2025b", stale).toISOString(), "2027-01-10T06:00:00.000Z");
    assert.equal(resolveClosesAt(undefined, stale).toISOString(), "2027-01-10T06:00:00.000Z");
    const newer = new Date("2027-01-10T06:30:00.000Z"); // newer data is trusted as it stands
    assert.equal(resolveClosesAt("2027a", newer).toISOString(), newer.toISOString());
  });
  test("offsets come from timezone data, summer and winter", () => {
    assert.equal(zonedTimeToInstant("2027-04-10T14:00:00", "America/Edmonton").toISOString(), "2027-04-10T20:00:00.000Z");
    assert.equal(zonedTimeToInstant("2027-01-09T23:59:00", "America/Edmonton").toISOString(), "2027-01-10T05:59:00.000Z");
    assert.equal(zonedTimeToInstant("2026-01-10T00:00:00", "America/Edmonton").toISOString(), "2026-01-10T07:00:00.000Z", "the old winter offset, before the change");
  });
});

describe("saving replies", () => {
  test("individual attending: total counts the respondent", async () => {
    reset();
    const saved = await createRsvp(deps, { createKey: key(), name: "  Ada   Test ", party: "individual", householdName: "Ignored", attending: true, adults: 1, children: 0, total: 99 });
    assert.equal(saved.created, true);
    assert.deepEqual({ ...saved.response, updatedAt: undefined }, { name: "Ada Test", party: "individual", householdName: null, attending: true, adults: 1, children: 0, total: 1, revision: 1, updatedAt: undefined });
    assert.match(saved.editToken, /^[A-Za-z0-9_-]{43}$/);
  });

  test("household with children: server calculates the total", async () => {
    reset();
    const saved = await createRsvp(deps, { createKey: key(), name: "Ben Test", party: "household", householdName: "The Test Family", attending: true, adults: 2, children: 3, total: 1 });
    assert.equal(saved.response.total, 5);
    assert.equal(saved.response.householdName, "The Test Family");
    assert.equal(outbox.length, 1);
    assert.match(outbox[0].subject, /^JE27 RSVP new: Ben Test \(The Test Family\), attending, 5 guests$/);
    assert.match(outbox[0].text, /Status: NEW response/);
    assert.match(outbox[0].text, /Adults \(including the respondent\): 2\nChildren: 3\nTotal attending: 5/);
    assert.equal(outbox[0].to, "couple@example.test");
  });

  test("declining means zero attending, whatever counts are sent", async () => {
    reset();
    const saved = await createRsvp(deps, { createKey: key(), name: "Cy Test", party: "individual", attending: false, adults: 4, children: 2 });
    assert.deepEqual([saved.response.adults, saved.response.children, saved.response.total], [0, 0, 0]);
    assert.match(outbox[0].text, /Attendance: Declining/);
    assert.match(outbox[0].text, /Total attending: 0/);
  });

  test("no attendance cap: a large safe integer is accepted and stored exactly", async () => {
    reset();
    const saved = await createRsvp(deps, { createKey: key(), name: "Big Test", party: "household", attending: true, adults: 4000000000, children: 250 });
    assert.equal(saved.response.total, 4000000250);
    const again = await readRsvp(deps, saved.editToken);
    assert.equal(again.adults, 4000000000);
  });

  test("invalid counts and names are refused and nothing is stored", async () => {
    reset();
    const n = await count("rsvps");
    const base = { name: "Dee Test", party: "individual", attending: true, adults: 1, children: 0 };
    for (const bad of [
      { adults: -1 },
      { adults: 1.5 },
      { adults: "2" },
      { adults: 0 },
      { adults: Number.MAX_SAFE_INTEGER + 1 },
      { adults: Number.MAX_SAFE_INTEGER, children: 1 },
      { children: -2 },
      { children: 0.5 },
      { name: "   " },
      { name: "x".repeat(121) },
      { party: "couple" },
      { attending: "yes" },
    ]) {
      await rejects(createRsvp(deps, { ...base, ...bad, createKey: key() }), "invalid");
    }
    await rejects(createRsvp(deps, { ...base }), "invalid"); // no create key
    assert.equal(await count("rsvps"), n);
    assert.equal(outbox.length, 0);
  });
});

describe("duplicates", () => {
  test("the same form sent twice, or five times at once, makes one record and one email", async () => {
    reset();
    const n = await count("rsvps");
    const input = { createKey: key(), name: "Eve Test", party: "individual", attending: true, adults: 2, children: 0 };
    const results = await Promise.all(Array.from({ length: 5 }, () => createRsvp(deps, input)));
    const retry = await createRsvp(deps, { ...input, adults: 7 });
    assert.equal(await count("rsvps"), n + 1);
    assert.equal(results.filter((r) => r.created).length, 1);
    assert.equal(new Set([...results, retry].map((r) => r.editToken)).size, 1, "every reply carries the same edit token");
    assert.equal(retry.created, false);
    assert.equal(retry.response.adults, 2, "a retried create does not overwrite the saved reply");
    assert.equal(outbox.length, 1);
    assert.equal((await readRsvp(deps, retry.editToken)).name, "Eve Test");
  });
});

describe("private editing", () => {
  test("editing updates the same record and reports what changed", async () => {
    reset();
    const created = await createRsvp(deps, { createKey: key(), name: "Fay Test", party: "individual", attending: true, adults: 1, children: 0 });
    const n = await count("rsvps");
    const updated = await updateRsvp(deps, created.editToken, { name: "Fay Test", party: "household", householdName: "Test House", attending: true, adults: 2, children: 1 });
    assert.equal(updated.changed, true);
    assert.equal(updated.response.revision, 2);
    assert.equal(updated.response.total, 3);
    assert.equal(await count("rsvps"), n, "no second record");
    assert.equal(outbox.length, 2);
    assert.match(outbox[1].subject, /^JE27 RSVP updated: Fay Test \(Test House\), attending, 3 guests$/);
    assert.match(outbox[1].text, /Status: UPDATED response \(revision 2\)/);
    assert.match(outbox[1].text, /What changed:\n- Replying as: Individual -> Household\n- Household name: \(none\) -> Test House\n- Adults: 1 -> 2\n- Children: 0 -> 1\n- Total attending: 1 -> 3/);

    const same = await updateRsvp(deps, created.editToken, { name: "Fay Test", party: "household", householdName: "Test House", attending: true, adults: 2, children: 1 });
    assert.equal(same.changed, false);
    assert.equal(same.response.revision, 2);
    assert.equal(outbox.length, 2, "an identical save sends nothing");

    const declined = await updateRsvp(deps, created.editToken, { name: "Fay Test", party: "household", householdName: "Test House", attending: false });
    assert.equal(declined.response.total, 0);
    assert.match(outbox[2].text, /- Attendance: Attending -> Declining/);
    assert.match(outbox[2].text, /- Total attending: 3 -> 0/);
  });

  test("a reply cannot be read or changed without its own token", async () => {
    reset();
    const a = await createRsvp(deps, { createKey: key(), name: "Gus Test", party: "individual", attending: true, adults: 1, children: 0 });
    const b = await createRsvp(deps, { createKey: key(), name: "Hal Test", party: "individual", attending: true, adults: 1, children: 0 });
    const [{ id }] = await rows("SELECT id FROM rsvps WHERE respondent_name = 'Gus Test'");
    const change = { name: "Intruder", party: "individual", attending: false };
    await rejects(readRsvp(deps, undefined), "unauthorised");
    await rejects(readRsvp(deps, ""), "unauthorised");
    await rejects(updateRsvp(deps, null, change), "unauthorised");
    for (const guess of [id, "Gus Test", a.editToken.slice(0, -1) + (a.editToken.endsWith("A") ? "B" : "A"), a.editToken.toUpperCase(), "x".repeat(43), "' OR 1=1 --"]) {
      await rejects(readRsvp(deps, guess), "not_found");
      await rejects(updateRsvp(deps, guess, change), "not_found");
    }
    assert.equal((await readRsvp(deps, a.editToken)).name, "Gus Test");
    assert.equal((await readRsvp(deps, b.editToken)).name, "Hal Test", "one token opens only its own reply");
    assert.equal((await readRsvp(deps, a.editToken)).revision, 1);
  });

  test("the database holds hashes only: no edit token and no create key", async () => {
    reset();
    const createKey = key();
    const saved = await createRsvp(deps, { createKey, name: "Ivy Test", party: "individual", attending: true, adults: 1, children: 0 });
    const dump = JSON.stringify([...(await rows("SELECT * FROM rsvps")), ...(await rows("SELECT * FROM rsvp_notifications"))]);
    assert.equal(dump.includes(saved.editToken), false);
    assert.equal(dump.includes(createKey), false);
    assert.equal(outbox.some((m) => (m.subject + m.text + m.messageId).includes(saved.editToken)), false, "the email carries no edit token");
  });
});

describe("email failure and retry", () => {
  test("the reply is saved when the email fails; a retry sends it once", async () => {
    reset();
    mailOk = false;
    const saved = await createRsvp(deps, { createKey: key(), name: "Jo Test", party: "individual", attending: true, adults: 1, children: 1 });
    assert.equal(saved.created, true);
    assert.equal(saved.notification, "failed");
    assert.equal((await readRsvp(deps, saved.editToken)).total, 2);
    let [note] = await rows("SELECT n.* FROM rsvp_notifications n JOIN rsvps r ON r.id = n.rsvp_id WHERE r.respondent_name = 'Jo Test'");
    assert.deepEqual([note.status, note.attempts, note.last_error], ["failed", 1, "simulated mail outage"]);

    mailOk = true;
    const n = await count("rsvps");
    const [first, second] = await Promise.all([retryNotifications(deps), retryNotifications(deps)]);
    assert.equal(first.sent + second.sent, 1, "two retries at once still send one email");
    assert.equal(outbox.filter((m) => m.subject.includes("Jo Test")).length, 1);
    assert.equal((await retryNotifications(deps)).attempted, 0, "nothing left to retry");
    assert.equal(outbox.filter((m) => m.subject.includes("Jo Test")).length, 1);
    assert.equal(await count("rsvps"), n, "retrying creates no RSVP");
    [note] = await rows("SELECT n.* FROM rsvp_notifications n JOIN rsvps r ON r.id = n.rsvp_id WHERE r.respondent_name = 'Jo Test'");
    assert.deepEqual([note.status, note.attempts], ["sent", 2]);
    assert.equal(await deliverNotification(deps, note.rsvp_id, 1), "skipped", "a sent revision is never sent again");
  });

  test("retries are bounded: five attempts per revision, then it stops", async () => {
    reset();
    mailOk = false;
    await createRsvp(deps, { createKey: key(), name: "Kit Test", party: "individual", attending: false });
    for (let i = 0; i < 8; i++) await retryNotifications(deps);
    const [note] = await rows("SELECT n.* FROM rsvp_notifications n JOIN rsvps r ON r.id = n.rsvp_id WHERE r.respondent_name = 'Kit Test'");
    assert.equal(note.attempts, MAX_NOTIFICATION_ATTEMPTS);
    const last = await retryNotifications(deps);
    assert.equal(last.attempted, 0);
    assert.ok(last.exhausted >= 1);
    assert.equal(outbox.length, 0);
    await db.query("UPDATE rsvp_notifications SET status = 'sent' WHERE status <> 'sent'"); // leave nothing owed for later tests
  });

  test("each revision owes exactly one notification row", async () => {
    reset();
    const saved = await createRsvp(deps, { createKey: key(), name: "Lea Test", party: "individual", attending: true, adults: 1, children: 0 });
    await updateRsvp(deps, saved.editToken, { name: "Lea Test", party: "individual", attending: true, adults: 3, children: 0 });
    const notes = await rows("SELECT n.revision, n.kind, n.status FROM rsvp_notifications n JOIN rsvps r ON r.id = n.rsvp_id WHERE r.respondent_name = 'Lea Test' ORDER BY revision");
    assert.deepEqual(notes, [
      { revision: 1, kind: "new", status: "sent" },
      { revision: 2, kind: "updated", status: "sent" },
    ]);
    assert.notEqual(outbox[0].messageId, outbox[1].messageId);
  });
});

describe("the Calgary cutoff", () => {
  test("accepted in the final minute, refused from local midnight", async () => {
    reset();
    const reply = { name: "Max Test", party: "individual", attending: true, adults: 1, children: 0 };
    clock = new Date("2027-01-10T05:59:59.999Z"); // 9 January, 11:59:59.999 p.m. in Calgary
    const saved = await createRsvp(deps, { ...reply, createKey: key() });
    const edited = await updateRsvp(deps, saved.editToken, { ...reply, adults: 2 });
    assert.equal(edited.response.total, 2);

    clock = new Date("2027-01-10T06:00:00.000Z"); // 10 January, midnight in Calgary
    const n = await count("rsvps");
    const sent = outbox.length;
    await rejects(createRsvp(deps, { ...reply, name: "Late Test", createKey: key() }), "closed");
    await rejects(updateRsvp(deps, saved.editToken, { ...reply, adults: 5 }), "closed");
    assert.equal(await count("rsvps"), n);
    assert.equal(outbox.length, sent);
    const still = await readRsvp(deps, saved.editToken);
    assert.deepEqual([still.adults, still.revision], [2, 2], "the saved reply is unchanged and still readable by its owner");
  });
});

describe("database failure", () => {
  test("an unreachable database fails the request and sends no email", async () => {
    reset();
    const down = createPgDb("postgres://postgres:x@127.0.0.1:9/none");
    await assert.rejects(createRsvp({ ...deps, db: down }, { createKey: key(), name: "Ned Test", party: "individual", attending: true, adults: 1, children: 0 }), (e) => !(e instanceof RsvpError));
    assert.equal(outbox.length, 0);
    await down.close();
  });
});

describe("rate limiting (shared, in the database)", () => {
  const limits = { requests: { max: 1000, windowSec: 600 }, creates: { max: 3, windowSec: 3600 }, edits: { max: 2, windowSec: 3600 } };
  const reply = (name: string) => ({ createKey: key(), name, party: "individual", attending: true, adults: 1, children: 0 });

  test("new replies are limited per address; idempotent retries are never counted", async () => {
    reset();
    const limited = { ...deps, limits };
    const first = reply("Rate One");
    await createRsvp(limited, first, "client-a");
    for (let i = 0; i < 12; i++) assert.equal((await createRsvp(limited, first, "client-a")).created, false);
    await createRsvp(limited, reply("Rate Two"), "client-a");
    await createRsvp(limited, reply("Rate Three"), "client-a");
    const n = await count("rsvps");
    const sent = outbox.length;
    const fourth = reply("Rate Four");
    await assert.rejects(createRsvp(limited, fourth, "client-a"), (e: unknown) => e instanceof RsvpError && e.code === "rate_limited" && (e.retryAfter ?? 0) > 0 && e.retryAfter! <= 3600);
    assert.equal(await count("rsvps"), n, "the refused reply was rolled back, not stored");
    assert.equal(outbox.length, sent, "and sent no email");
    assert.equal((await createRsvp(limited, first, "client-a")).created, false, "a retry of an earlier reply still gets its answer");
    assert.equal((await createRsvp(limited, reply("Rate Other"), "client-b")).created, true, "another address is unaffected");

    // A second server instance (its own connection pool) sees the same counters.
    const other = createPgDb(database.url);
    await rejects(createRsvp({ ...limited, db: other }, reply("Rate Five"), "client-a"), "rate_limited");
    await other.close();

    clock = new Date(BEFORE.getTime() + 3600 * 1000); // the next window
    assert.equal((await createRsvp(limited, fourth, "client-a")).created, true);
  });

  test("changed edits are limited; identical saves are not counted", async () => {
    reset();
    const limited = { ...deps, limits };
    const saved = await createRsvp(limited, reply("Rate Edit"), "client-e");
    const edit = (adults: number) => updateRsvp(limited, saved.editToken, { name: "Rate Edit", party: "individual", attending: true, adults, children: 0 }, "client-e");
    await edit(2);
    for (let i = 0; i < 6; i++) assert.equal((await edit(2)).changed, false);
    await edit(3);
    await rejects(edit(4), "rate_limited");
    assert.deepEqual([(await readRsvp(limited, saved.editToken, "client-e")).adults, (await readRsvp(deps, saved.editToken)).revision], [3, 3]);
  });

  test("a flood of requests from one address is refused, valid or not", async () => {
    reset();
    const limited = { ...deps, limits: { ...limits, requests: { max: 5, windowSec: 600 } } };
    for (let i = 0; i < 5; i++) await rejects(readRsvp(limited, "x".repeat(43), "client-f"), "not_found");
    await rejects(readRsvp(limited, "x".repeat(43), "client-f"), "rate_limited");
    await rejects(createRsvp(limited, reply("Rate Flood"), "client-f"), "rate_limited");
    assert.equal((await rows("SELECT 1 FROM rsvps WHERE respondent_name = 'Rate Flood'")).length, 0);
  });

  test("only a hash of the address is stored", async () => {
    const stored = await rows("SELECT DISTINCT client FROM rsvp_rate_limits");
    assert.ok(stored.length > 0);
    const { clientKey } = await import("../lib/rsvp/ratelimit");
    const hashed = clientKey(new Headers({ "x-forwarded-for": "203.0.113.7, 10.0.0.1" }));
    assert.match(hashed, /^[0-9a-f]{32}$/);
    assert.equal(hashed, clientKey(new Headers({ "x-forwarded-for": "203.0.113.7" })));
    assert.notEqual(hashed, clientKey(new Headers({ "x-forwarded-for": "203.0.113.8" })));
  });

  test("limits read from settings, with safe defaults", async () => {
    const { limitsFromEnv, DEFAULT_LIMITS } = await import("../lib/rsvp/ratelimit");
    assert.deepEqual(limitsFromEnv({} as NodeJS.ProcessEnv), DEFAULT_LIMITS);
    assert.deepEqual(DEFAULT_LIMITS, { requests: { max: 60, windowSec: 600 }, creates: { max: 10, windowSec: 3600 }, edits: { max: 30, windowSec: 3600 } });
    const custom = limitsFromEnv({ RSVP_RATE_CREATES: "25/1800", RSVP_RATE_EDITS: "off", RSVP_RATE_REQUESTS: "nonsense" } as unknown as NodeJS.ProcessEnv);
    assert.deepEqual(custom, { requests: DEFAULT_LIMITS.requests, creates: { max: 25, windowSec: 1800 }, edits: { max: 0, windowSec: 3600 } });
  });
});

describe("counts and the database column types", () => {
  test("count columns are bigint, wider than any safe integer", async () => {
    const cols = await rows("SELECT column_name, data_type FROM information_schema.columns WHERE table_name = 'rsvps' AND column_name IN ('adults', 'children', 'total') ORDER BY column_name");
    assert.deepEqual(cols.map((c: { data_type: string }) => c.data_type), ["bigint", "bigint", "bigint"]);
    assert.ok(9223372036854775807n > BigInt(Number.MAX_SAFE_INTEGER));
  });

  test("the largest safe counts are stored and read back exactly", async () => {
    reset();
    const max = Number.MAX_SAFE_INTEGER;
    const a = await createRsvp(deps, { createKey: key(), name: "Edge Max", party: "household", attending: true, adults: max, children: 0 });
    const b = await createRsvp(deps, { createKey: key(), name: "Edge Split", party: "household", attending: true, adults: max - 5, children: 5 });
    assert.deepEqual([(await readRsvp(deps, a.editToken)).adults, (await readRsvp(deps, a.editToken)).total], [max, max]);
    assert.deepEqual([(await readRsvp(deps, b.editToken)).children, (await readRsvp(deps, b.editToken)).total], [5, max]);
    const [raw] = await rows("SELECT adults::text, total::text FROM rsvps WHERE respondent_name = 'Edge Max'");
    assert.deepEqual([raw.adults, raw.total], ["9007199254740991", "9007199254740991"]);
  });

  test("unrepresentable values are refused with a clear message", async () => {
    reset();
    const base = { name: "Edge Bad", party: "individual", attending: true, adults: 1, children: 0 };
    const message = async (patch: object) => {
      try {
        await createRsvp(deps, { ...base, ...patch, createKey: key() });
        return "accepted";
      } catch (e) {
        return e instanceof RsvpError && e.code === "invalid" ? Object.values(e.fields ?? {}).join(" ") : "other error";
      }
    };
    for (const patch of [{ adults: 2 ** 53 }, { adults: 1e21 }, { adults: Infinity }, { adults: NaN }, { adults: -3 }, { adults: 1.25 }, { adults: "4" }, { adults: null }, { adults: [2] }, { children: 2 ** 53 }, { children: "1" }, { children: -1 }]) {
      assert.match(await message(patch), /whole number, written in digits, no larger than 9,007,199,254,740,991/, JSON.stringify(patch));
    }
    assert.match(await message({ adults: Number.MAX_SAFE_INTEGER, children: 1 }), /too many to add up exactly/);
    assert.match(await message({ adults: Number.MAX_SAFE_INTEGER - 1, children: 2 }), /too many to add up exactly/);
    assert.equal(await message({ adults: -0 === 0 ? 1 : 1, children: -0 }), "accepted", "negative zero is plain zero");
    assert.equal((await rows("SELECT children::text FROM rsvps WHERE respondent_name = 'Edge Bad'"))[0].children, "0");
  });
});

describe("cutoff agreement", () => {
  test("confirmed instant, timezone calculation, fallback and the database all say 2027-01-10T06:00:00Z", async () => {
    const { rsvp } = await import("../content/site");
    const confirmed = "2027-01-10T06:00:00.000Z";
    assert.equal(rsvp.timeZone, "America/Edmonton");
    assert.equal(new Date(rsvp.closesAtUtc).toISOString(), confirmed);
    assert.equal(zonedTimeToInstant(rsvp.closesAtLocal, rsvp.timeZone).toISOString(), confirmed, "this server's timezone data");
    assert.equal(RSVP_CLOSES_AT.toISOString(), confirmed, "what the server enforces");
    assert.equal(resolveClosesAt("2019c", new Date("2027-01-10T07:00:00Z")).toISOString(), confirmed, "fallback on stale data");
    assert.equal(resolveClosesAt("not-a-version", new Date("2027-01-10T07:00:00Z")).toISOString(), confirmed, "fallback on unknown data");
    const [{ at }] = await rows("SELECT ('2027-01-10 00:00:00'::timestamp AT TIME ZONE 'America/Edmonton') AS at");
    assert.equal(new Date(at).toISOString(), confirmed, "PostgreSQL's timezone data");
    assert.equal(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Edmonton", dateStyle: "long", timeStyle: "short" }).format(new Date(Date.parse(confirmed) - 60000)), "January 9, 2027 at 11:59 p.m.");
  });
});

describe("retry runs", () => {
  test("overlapping runs: one works, the other stands down; the lease is released afterwards", async () => {
    reset();
    mailOk = false;
    await createRsvp(deps, { createKey: key(), name: "Lease One", party: "individual", attending: true, adults: 1, children: 0 });
    await createRsvp(deps, { createKey: key(), name: "Lease Two", party: "individual", attending: true, adults: 1, children: 0 });
    mailOk = true;
    const slow: Deps = { ...deps, mailer: { send: async (m) => (await new Promise((r) => setTimeout(r, 150)), mailer.send(m)) } };
    const runs = await Promise.all([retryNotifications(slow), retryNotifications(slow), retryNotifications(slow)]);
    assert.equal(runs.filter((r) => r.ran).length, 1, "exactly one run held the lease");
    assert.equal(runs.reduce((n, r) => n + r.sent, 0), 2);
    assert.equal(outbox.filter((m) => /Lease (One|Two)/.test(m.subject)).length, 2, "each owed email sent once");
    const next = await retryNotifications(deps);
    assert.deepEqual([next.ran, next.attempted], [true, 0], "the lease was released");
  });

  test("a run that died leaves a lease that expires by itself", async () => {
    reset();
    await db.query("UPDATE rsvp_locks SET locked_until = $1 WHERE name = 'notification-retry'", [new Date(BEFORE.getTime() + 60000)]);
    assert.equal((await retryNotifications(deps)).ran, false);
    clock = new Date(BEFORE.getTime() + 61000);
    assert.equal((await retryNotifications(deps)).ran, true);
  });

  test("an interrupted send is recorded as uncertain, retried, and keeps one Message-ID", async () => {
    reset();
    const { deliveryUncertain } = await import("../lib/rsvp/mailer");
    assert.equal(deliveryUncertain({ code: "ETIMEDOUT", command: "DATA" }), true);
    assert.equal(deliveryUncertain({ code: "ECONNRESET" }), true);
    assert.equal(deliveryUncertain({ code: "EAUTH", command: "AUTH PLAIN", responseCode: 535 }), false);
    assert.equal(deliveryUncertain({ code: "ECONNECTION", command: "CONN" }), false);
    assert.equal(deliveryUncertain({ code: "EMESSAGE", command: "DATA", responseCode: 552 }), false, "the server answered and refused");

    // The mail server took the message, then the connection dropped before its answer.
    const flaky: Deps = { ...deps, mailer: { send: async (m) => (outbox.push(m), Promise.reject(Object.assign(new Error("Connection closed unexpectedly"), { uncertain: true }))) } };
    const saved = await createRsvp(flaky, { createKey: key(), name: "Unsure Test", party: "individual", attending: true, adults: 1, children: 0 });
    assert.equal(saved.created, true);
    const [note] = await rows("SELECT n.status, n.last_error FROM rsvp_notifications n JOIN rsvps r ON r.id = n.rsvp_id WHERE r.respondent_name = 'Unsure Test'");
    assert.equal(note.status, "failed");
    assert.match(note.last_error, /^Delivery uncertain \(may have been received\): Connection closed unexpectedly/);
    clock = new Date(BEFORE.getTime() + 120000); // the previous test moved the test clock forward
    const run = await retryNotifications(deps);
    assert.equal(run.sent, 1);
    const copies = outbox.filter((m) => m.subject.includes("Unsure Test"));
    assert.equal(copies.length, 2, "this is the documented case where a second copy can arrive");
    assert.equal(copies[0].messageId, copies[1].messageId, "both copies carry the same Message-ID");
  });
});

describe("notification mode", () => {
  test("suppress: replies are saved, nothing is sent, and the record says 'suppressed', not 'sent'", async () => {
    reset();
    const quiet: Deps = { ...deps, notifications: "suppress" };
    const saved = await createRsvp(quiet, { createKey: key(), name: "Quiet Test", party: "individual", attending: true, adults: 1, children: 0 });
    const edited = await updateRsvp(quiet, saved.editToken, { name: "Quiet Test", party: "individual", attending: true, adults: 2, children: 0 });
    assert.deepEqual([saved.created, saved.notification, edited.changed, edited.notification], [true, "suppressed", true, "suppressed"]);
    assert.equal(outbox.length, 0, "no email left the server");
    const notes = await rows("SELECT n.revision, n.status, n.attempts, n.sent_at, n.last_error FROM rsvp_notifications n JOIN rsvps r ON r.id = n.rsvp_id WHERE r.respondent_name = 'Quiet Test' ORDER BY revision");
    assert.deepEqual(notes.map((n: { status: string; attempts: number; sent_at: unknown }) => [n.status, n.attempts, n.sent_at]), [["suppressed", 0, null], ["suppressed", 0, null]]);
    assert.match(notes[0].last_error, /^Suppressed: .*No email was sent\.$/);

    clock = new Date(BEFORE.getTime() + 600000);
    const run = await retryNotifications(deps); // even with sending switched back on
    assert.equal(outbox.length, 0, "a suppressed notice is never sent later by the retry");
    assert.equal(run.sent, 0);
  });

  test("suppress also covers the retry: owed notices are marked suppressed, not sent", async () => {
    reset();
    clock = new Date(BEFORE.getTime() + 1200000);
    mailOk = false;
    await createRsvp(deps, { createKey: key(), name: "Quiet Owed", party: "individual", attending: true, adults: 1, children: 0 });
    mailOk = true;
    const run = await retryNotifications({ ...deps, notifications: "suppress" });
    assert.deepEqual([run.ran, run.sent, run.suppressed], [true, 0, 1]);
    assert.equal(outbox.length, 0);
  });

  test("default mode: previews suppress, production and local send, an explicit setting wins", async () => {
    const { notificationMode } = await import("../lib/rsvp/runtime");
    const mode = (env: Record<string, string>) => notificationMode(env as unknown as NodeJS.ProcessEnv);
    assert.equal(mode({ VERCEL_ENV: "preview" }), "suppress");
    assert.equal(mode({ VERCEL_ENV: "production" }), "send");
    assert.equal(mode({}), "send");
    assert.equal(mode({ VERCEL_ENV: "preview", RSVP_NOTIFICATIONS: "send" }), "send");
    assert.equal(mode({ VERCEL_ENV: "production", RSVP_NOTIFICATIONS: "suppress" }), "suppress");
    assert.equal(mode({ VERCEL_ENV: "preview", RSVP_NOTIFICATIONS: "maybe" }), "suppress");
  });

  test("an existing database is upgraded once to accept 'suppressed'", async () => {
    assert.deepEqual((await rows("SELECT version FROM rsvp_schema ORDER BY version")).map((r: { version: number }) => r.version), [2]);
    const again = createPgDb(database.url);
    await again.ready();
    await again.close();
    assert.equal((await rows("SELECT count(*) AS n FROM rsvp_schema"))[0].n, "1");
  });
});
