// Focused HTTP checks for the Stage 3 hardening: rate limits shared between two
// server instances, count validation, the cutoff as seen by server and browser,
// and the retry endpoint's secret. Run: npm run build && npm run test:hardening
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import pg from "pg";
import puppeteer from "puppeteer-core";
import { createTestDatabase, ensurePostgres } from "./helpers.mjs";

const PORTS = [3030, 3031];
const CRON_SECRET = "local-test-cron-secret-0002";
const CHROME = [process.env.CHROME_PATH, "C:/Program Files/Google/Chrome/Application/chrome.exe", "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "/usr/bin/google-chrome"].find((p) => p && existsSync(p));

const results = [];
const check = (name, pass, detail = "") => {
  results.push({ name, pass: !!pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"}  ${name}${detail ? `  (${detail})` : ""}`);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const key = () => crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");

await ensurePostgres();
const database = await createTestDatabase();
const env = { ...process.env, DATABASE_URL: database.url, CRON_SECRET, RSVP_RATE_CREATES: "3/3600", RSVP_RATE_EDITS: "2/3600", RSVP_RATE_REQUESTS: "400/600", RSVP_NOTIFICATIONS: "send", RSVP_NOTIFY_TO: "nobody@example.invalid", SMTP_HOST: "127.0.0.1", SMTP_PORT: "9", SMTP_USER: "none@example.invalid", SMTP_PASS: "not-a-real-password", EMAIL_FROM: "none@example.invalid" };
const servers = PORTS.map((port) => spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--port", String(port)], { env, stdio: "ignore" }));
const base = (i) => `http://localhost:${PORTS[i]}`;
const call = async (i, method, { ip = "198.51.100.10", token, body, raw } = {}) => {
  const res = await fetch(`${base(i)}/api/rsvp`, {
    method,
    headers: { "x-forwarded-for": ip, ...(body || raw ? { "Content-Type": "application/json" } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: raw ?? (body ? JSON.stringify(body) : undefined),
  });
  return { status: res.status, retryAfter: res.headers.get("retry-after"), data: await res.json().catch(() => null) };
};
const sql = async (text, params) => {
  const c = new pg.Client({ connectionString: database.url });
  await c.connect();
  try {
    return (await c.query(text, params)).rows;
  } finally {
    await c.end();
  }
};
const reply = (name, extra = {}) => ({ createKey: key(), name, party: "individual", attending: true, adults: 1, children: 0, ...extra });

let browser;
try {
  for (const i of [0, 1]) {
    for (let n = 0; n < 80; n++) {
      try {
        if ((await fetch(`${base(i)}/api/rsvp`)).ok) break;
      } catch {}
      await sleep(250);
    }
  }

  // ---------- Rate limiting ----------
  const first = reply("Limit One");
  const a = await call(0, "POST", { body: first });
  const repeats = [];
  for (let n = 0; n < 15; n++) repeats.push(await call(n % 2, "POST", { body: first }));
  check("15 retries of the same reply, across both instances: all answered, none counted, same token", a.status === 201 && repeats.every((r) => r.status === 200 && r.data.created === false && r.data.editToken === a.data.editToken));
  const b = await call(1, "POST", { body: reply("Limit Two") });
  const c = await call(0, "POST", { body: reply("Limit Three") });
  const fourth = reply("Limit Four");
  const d0 = await call(0, "POST", { body: fourth });
  const d1 = await call(1, "POST", { body: fourth });
  check("Default-style limit (here 3 new replies an hour per address): the 4th is refused with 429 on both instances", b.status === 201 && c.status === 201 && d0.status === 429 && d1.status === 429 && d0.data.error === "rate_limited", `${d0.status}/${d1.status}`);
  check("429 carries Retry-After and a clear 'nothing was recorded' message", Number(d0.retryAfter) > 0 && Number(d0.retryAfter) <= 3600 && /Nothing was recorded/.test(d0.data.message), `Retry-After ${d0.retryAfter}s`);
  check("The refused reply was not stored", (await sql("SELECT 1 FROM rsvps WHERE respondent_name = 'Limit Four'")).length === 0 && Number((await sql("SELECT count(*) AS n FROM rsvps"))[0].n) === 3);
  const e = await call(0, "POST", { body: first });
  const other = await call(0, "POST", { ip: "198.51.100.77", body: reply("Limit Other") });
  check("While limited, a retry of an earlier reply still succeeds; another address is unaffected", e.status === 200 && e.data.editToken === a.data.editToken && other.status === 201);
  const t = a.data.editToken;
  const edit = (adults, i = 0) => call(i, "PUT", { token: t, body: { name: "Limit One", party: "individual", attending: true, adults, children: 0 } });
  const edits = [await edit(2), await edit(2, 1), await edit(2), await edit(3, 1), await edit(4), await edit(4, 1)];
  check("Edits: identical saves not counted; the 3rd changed edit in the hour is refused (limit 2)", edits.map((x) => x.status).join(",") === "200,200,200,200,429,429" && (await call(0, "GET", { token: t })).data.response.adults === 3, edits.map((x) => x.status).join(","));
  const stored = await sql("SELECT DISTINCT client FROM rsvp_rate_limits");
  check("Rate-limit rows hold a hash, never the address", stored.length >= 2 && stored.every((r) => /^[0-9a-f]{32}$/.test(r.client)) && !JSON.stringify(stored).includes("198.51"));
  const status = await call(0, "GET");
  check("The open/closed status check is not rate limited and touches no counter", status.status === 200 && status.data.open === true);

  // ---------- Counts ----------
  const ip = "198.51.100.20";
  const max = await call(0, "POST", { ip, body: reply("Count Max", { party: "household", adults: 9007199254740991 }) });
  const over = await call(0, "POST", { ip, raw: `{"createKey":"${key()}","name":"Count Over","party":"individual","attending":true,"adults":9007199254740992,"children":0}` });
  const huge = await call(0, "POST", { ip, raw: `{"createKey":"${key()}","name":"Count Huge","party":"individual","attending":true,"adults":1e400,"children":0}` });
  const sum = await call(0, "POST", { ip, body: reply("Count Sum", { adults: 9007199254740991, children: 1 }) });
  const text = await call(0, "POST", { ip, body: reply("Count Text", { adults: "5" }) });
  const neg = await call(0, "POST", { ip, body: reply("Count Neg", { children: -1 }) });
  check("Largest safe count accepted and returned exactly", max.status === 201 && max.data.response.total === 9007199254740991);
  check("Beyond-safe, infinite, unsafe-sum, text and negative counts refused with 422 and a clear field message", [over, huge, sum, text, neg].every((r) => r.status === 422) && /no larger than 9,007,199,254,740,991/.test(over.data.fields.adults) && /too many to add up exactly/.test(sum.data.fields.adults) && /whole number/.test(neg.data.fields.children), [over, huge, sum, text, neg].map((r) => r.status).join(","));
  check("None of the refused counts was stored", (await sql("SELECT 1 FROM rsvps WHERE respondent_name LIKE 'Count %' AND respondent_name <> 'Count Max'")).length === 0);

  // ---------- Retry endpoint ----------
  const retry = (i, headers) => fetch(`${base(i)}/api/rsvp/notifications`, { headers });
  const codes = [
    (await retry(0)).status,
    (await retry(0, { Authorization: "Bearer wrong-secret-value-000" })).status,
    (await retry(0, { Authorization: CRON_SECRET })).status,
    (await retry(0, { Authorization: `Bearer ${CRON_SECRET}x` })).status,
    (await fetch(`${base(0)}/api/rsvp/notifications?secret=${CRON_SECRET}`)).status,
  ];
  check("Retry endpoint: missing, wrong, unprefixed, near-miss and query-string secrets all get 401", codes.join(",") === "401,401,401,401,401", codes.join(","));
  const owedBefore = await sql("SELECT status, attempts FROM rsvp_notifications ORDER BY created_at");
  const runs = await Promise.all([0, 1, 0, 1].map((i) => retry(i, { Authorization: `Bearer ${CRON_SECRET}`, "user-agent": "vercel-cron/1.0" }).then((r) => r.json())));
  const owedAfter = await sql("SELECT status, attempts FROM rsvp_notifications ORDER BY created_at");
  const attemptsAdded = owedAfter.reduce((n, r) => n + r.attempts, 0) - owedBefore.reduce((n, r) => n + r.attempts, 0);
  check("Correct secret as Vercel sends it (GET, Bearer): accepted", runs.every((r) => typeof r.ran === "boolean"));
  check("Four overlapping retry runs on two instances: one holds the lease, each owed email is claimed once", runs.filter((r) => r.ran).length === 1 && attemptsAdded === runs.find((r) => r.ran).attempted && attemptsAdded <= 10, `ran ${runs.filter((r) => r.ran).length}, attempts added ${attemptsAdded}`);
  check("Bounded: batch of at most 10 per run; no email configured here, so each is recorded failed, not lost", runs.find((r) => r.ran).attempted <= 10 && owedAfter.every((r) => r.status === "failed" && r.attempts <= 5));
  for (let n = 0; n < 6; n++) await retry(0, { Authorization: `Bearer ${CRON_SECRET}` });
  const final = await sql("SELECT max(attempts) AS most, count(*) FILTER (WHERE status = 'sent') AS sent FROM rsvp_notifications");
  check("Bounded: after repeated runs no notification exceeds 5 attempts", final[0].most === 5, `most attempts ${final[0].most}`);

  // ---------- Cutoff: server, API and browser agree ----------
  browser = await puppeteer.launch({ executablePath: CHROME, headless: true });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844 });
  await page.setExtraHTTPHeaders({ "x-forwarded-for": "198.51.100.10" });
  await page.goto(`${base(0)}/#rsvp`, { waitUntil: "networkidle2" });
  const seen = await page.evaluate(async () => {
    const api = await fetch("/api/rsvp").then((r) => r.json());
    const at = new Date(api.closesAt);
    const local = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Edmonton", dateStyle: "long", timeStyle: "short" }).format(d);
    return { api: api.closesAt, at: local(at), minuteBefore: local(new Date(at.getTime() - 60000)), offset: new Intl.DateTimeFormat("en-CA", { timeZone: "America/Edmonton", timeZoneName: "longOffset" }).format(at), shown: document.getElementById("rsvp").innerText.includes("Please respond by 9 January 2027, 11:59 p.m. Calgary time.") };
  });
  check("Server cutoff is 2027-01-10T06:00:00.000Z", seen.api === "2027-01-10T06:00:00.000Z", seen.api);
  check("The browser's own timezone data agrees: that instant is midnight, 10 January, in Calgary (UTC-6), one minute after 11:59 p.m. on the 9th", seen.at === "January 10, 2027 at 12:00 a.m." && seen.minuteBefore === "January 9, 2027 at 11:59 p.m." && /GMT-0?6/.test(seen.offset) && seen.shown, `${seen.at}; ${seen.offset}`);

  // ---------- The form's rate-limit message ----------
  await page.waitForFunction(() => document.querySelector(".rsvp-form")?.getAttribute("aria-busy") !== "true");
  await page.type('input[name="name"]', "Limit Browser");
  await page.click('button[aria-label="One adult more"]');
  await page.click(".rsvp-form button[type=submit]");
  await page.waitForFunction(() => document.querySelector(".rsvp-form .rsvp-status[role=alert]")?.textContent.trim(), { timeout: 15000 });
  const form = await page.evaluate(() => ({ problem: document.querySelector(".rsvp-form .rsvp-status[role=alert]").textContent, name: document.querySelector('input[name="name"]').value, adults: document.querySelector('input[name="adults"]').value, saved: !!document.querySelector(".rsvp-saved") }));
  check("In the form, a rate-limited reply shows a clear message, no confirmation, and keeps the input", /Too many replies/.test(form.problem) && /Nothing was recorded/.test(form.problem) && !form.saved && form.name === "Limit Browser" && form.adults === "2", form.problem.slice(0, 70));
} finally {
  if (browser) await browser.close();
  for (const s of servers) s.kill();
  await sleep(800);
  await database.drop().catch(() => {});
}

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length} of ${results.length} checks passed.`);
if (failed.length) {
  console.log("Failed:\n- " + failed.map((f) => `${f.name}${f.detail ? ` (${f.detail})` : ""}`).join("\n- "));
  process.exit(1);
}
